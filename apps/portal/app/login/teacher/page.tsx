import RoleLogin from "@/components/RoleLogin";

export default function TeacherLoginPage() {
  return (
    <RoleLogin
      config={{
        role: "TEACHER",
        carouselType: "TEACHER",
        title: "Teacher Portal",
        tag: "Teacher",
        kicker: "Teacher Portal",
      }}
    />
  );
}