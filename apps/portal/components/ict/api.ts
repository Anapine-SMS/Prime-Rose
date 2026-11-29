export class ExamRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function examRequest<T>(body?: object): Promise<T> {
  const response = await fetch("/api/ict", { method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const json = await response.json();
  if (!response.ok || !json.ok) {
    if (response.status === 401) window.location.assign("/ict/login");
    if (response.status === 428) window.location.assign("/ict/password");
    throw new ExamRequestError(json.error ?? "Could not connect to the exam server.", response.status);
  }
  return json.data as T;
}
