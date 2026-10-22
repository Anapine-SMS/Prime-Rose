import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma, logAudit, checkDurableRateLimit, clientIp, signPortalToken } from "@duga/core/server";
import { cookieOptions, getJwtLifetimeSeconds, COOKIE_NAMES } from "@duga/core";
import { ciEquals } from "@/lib/server/dbFilters";

// A real bcrypt hash of a value nobody will ever guess, compared against on
// every "account not found" path so a nonexistent-identifier request costs
// the same bcrypt.compare() time as a real one — otherwise the response
// timing alone reveals whether an account exists, before any credential has
// actually been verified.
const DUMMY_HASH = "$2a$10$C6UzMDM.H6dfI/f/IKcEeOgQ5yb2c1IWJlY7RRgAyU9U.Y0e2P1O2";

// Try a handful of common phone formats so "+2348030000000", "2348030000000",
// "08030000000" and "8030000000" all resolve to the same account.
function phoneVariants(raw: string): string[] {
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.length < 7) return [];
  const out = new Set<string>([raw, digits]);
  if (digits.startsWith("234")) {
    out.add(`+${digits}`);
    out.add(`0${digits.slice(3)}`);
    out.add(digits.slice(3));
  } else if (digits.startsWith("0")) {
    out.add(`234${digits.slice(1)}`);
    out.add(`+234${digits.slice(1)}`);
  } else {
    out.add(`0${digits}`);
    out.add(`234${digits}`);
    out.add(`+234${digits}`);
  }
  return [...out];
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const identifier = String(body.email ?? body.identifier ?? "").trim();
    const password = String(body.password ?? "");

    if (!identifier || !password) {
      return NextResponse.json({ ok: false, error: "Email, phone or ID and password are required" }, { status: 400 });
    }

    // Two independent throttles, checked together: one per source IP, and
    // one keyed on the identifier itself — an IP-based limit alone can be
    // sidestepped by rotating source IPs, but this one keeps biting
    // regardless of where the requests come from.
    const [rl, idLimit] = await Promise.all([
      checkDurableRateLimit(`login:${clientIp(request)}`, 10, 5 * 60_000),
      checkDurableRateLimit(`login:id:${identifier.toLowerCase()}`, 10, 5 * 60_000),
    ]);
    const blocked = !rl.allowed ? rl : !idLimit.allowed ? idLimit : null;
    if (blocked) {
      return NextResponse.json(
        { ok: false, error: "Too many login attempts. Please try again in a few minutes." },
        { status: 429, headers: { "Retry-After": String(blocked.retryAfterSeconds) } },
      );
    }

    const portal = String(body.portal ?? "family").toLowerCase();
    const requestedRole = String(body.role ?? "").toUpperCase();
    const familyRole = requestedRole === "PARENT" || requestedRole === "TEACHER" || requestedRole === "STUDENT" ? requestedRole : null;
    const phones = phoneVariants(identifier);
    const identityMatches = portal === "admin"
      ? [
          { email: identifier.toLowerCase() },
          ...phones.map((phone) => ({ phone })),
          { teacher: { is: { staffNumber: ciEquals(identifier) } } },
          { admin: { is: { staffNumber: ciEquals(identifier) } } },
        ]
      : familyRole === "STUDENT"
        ? [{ student: { is: { admissionNumber: ciEquals(identifier) } } }]
        : familyRole === "TEACHER"
          ? [
              { email: identifier.toLowerCase() },
              ...phones.map((phone) => ({ phone })),
              { teacher: { is: { staffNumber: ciEquals(identifier) } } },
            ]
          : [
              { email: identifier.toLowerCase() },
              ...phones.map((phone) => ({ phone })),
            ];
    const allowedRoles = portal === "admin"
      ? ["OWNER", "ADMIN", "BURSAR", "SECURITY"]
      : familyRole ? [familyRole] : ["PARENT", "TEACHER", "STUDENT"];

    // Scope candidates to the role-specific identifiers shown on each sign-in
    // screen. This prevents a shared phone number from selecting a linked
    // child's account instead of the parent's, and keeps student login based
    // on the admission number.
    const candidates = await prisma.user.findMany({
      where: {
        role: { in: allowedRoles as never[] },
        OR: identityMatches as never[],
      },
      include: { teacher: { select: { staffNumber: true } }, admin: { select: { staffNumber: true } }, student: { select: { admissionNumber: true } } },
      take: 10,
    });
    const user = candidates[0] ?? null;

    // Password is checked before anything else is revealed about the
    // account — always via bcrypt.compare (dummy hash when no account
    // matched at all), so neither the response message nor its timing lets
    // an attacker learn whether an identifier belongs to a real, suspended,
    // or nonexistent account without first supplying a correct password.
    // The school's status is fetched while bcrypt runs, not after it.
    const schoolPromise = user ? prisma.school.findUnique({ where: { id: user.schoolId }, select: { platformStatus: true, name: true } }).catch(() => null) : null;
    let valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    let mustChangePassword = user?.mustChangePassword ?? false;
    const hashAlreadyMatched = valid;
    const initialPassword = user?.role === "PARENT"
      ? user.phone ?? undefined
      : user?.role === "STUDENT"
        ? user.student?.admissionNumber
        : user && ["TEACHER", "ADMIN", "BURSAR", "SECURITY", "OWNER"].includes(user.role)
          ? user.admin?.staffNumber ?? user.teacher?.staffNumber
          : undefined;
    const staffPasswordAliases = user && ["TEACHER", "ADMIN", "BURSAR", "SECURITY", "OWNER"].includes(user.role)
      ? [user.admin?.staffNumber, user.teacher?.staffNumber].filter((value): value is string => Boolean(value))
      : [];
    // Parents from the old portal can still use their saved phone as the
    // temporary password. Existing staff and student accounts receive a
    // one-time ID-based bootstrap; changing that password disables the path.
    if (initialPassword && user) {
      const submitted = new Set(phoneVariants(password));
      const initialCredentialMatches = user.role === "PARENT"
        ? phoneVariants(initialPassword).some((variant) => submitted.has(variant))
        : [initialPassword, ...staffPasswordAliases]
            .some((credential) => credential.trim().toLowerCase() === password.trim().toLowerCase());
      if (initialCredentialMatches && (user.role === "PARENT" || user.mustChangePassword || user.initialPasswordEnabled)) {
        valid = true;
        mustChangePassword = true;
        if (!hashAlreadyMatched || !user.mustChangePassword || password !== initialPassword) {
          await prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: await bcrypt.hash(initialPassword, 12), mustChangePassword: true, initialPasswordEnabled: true, passwordChangedAt: new Date() },
          });
        }
      }
    }
    if (!user || !valid) {
      return NextResponse.json({ ok: false, error: "Invalid credentials" }, { status: 401 });
    }
    if (user.status !== "ACTIVE") {
      return NextResponse.json({ ok: false, error: "Account is suspended. Contact the school office." }, { status: 403 });
    }
    const school = await schoolPromise;
    if (school && school.platformStatus !== "ACTIVE") {
      const message =
        school.platformStatus === "SHUT_DOWN"
          ? "This school platform has been shut down by the administrator. Contact support."
          : "This school platform is currently suspended. Contact the administrator.";
      return NextResponse.json({ ok: false, error: message }, { status: 403 });
    }

    // Portal separation: admin & proprietor sign in via the admin portal;
    // students, parents & teachers sign in on the family portal.
    const isStaffRole = user.role === "OWNER" || user.role === "ADMIN" || user.role === "BURSAR" || user.role === "SECURITY";
    const requestedAdmin = portal === "admin";
    if (isStaffRole && !requestedAdmin) {
      return NextResponse.json({ ok: false, error: "Administrators and the proprietor sign in from the admin portal." }, { status: 403 });
    }
    if (!isStaffRole && requestedAdmin) {
      return NextResponse.json({ ok: false, error: "This is the school administration portal. Please sign in from the student & family portal instead." }, { status: 403 });
    }

    await Promise.all([
      prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
      logAudit({ schoolId: user.schoolId, userId: user.id, action: "auth.login", entityType: "User", entityId: user.id }),
    ]);

    const token = await signPortalToken({
      sub: user.id,
      schoolId: user.schoolId,
      role: user.role,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email ?? "",
    });

    const response = NextResponse.json({
      ok: true,
      user: { id: user.id, name: `${user.firstName} ${user.lastName}`, role: user.role, schoolId: user.schoolId, email: user.email ?? "", mustChangePassword },
    });
    response.cookies.set(COOKIE_NAMES.AUTH_COOKIE, token, cookieOptions(getJwtLifetimeSeconds(process.env.JWT_EXPIRES_IN)));
    return response;
  } catch (e) {
    console.error("login error:", e);
    return NextResponse.json({ ok: false, error: "Login failed" }, { status: 500 });
  }
}
