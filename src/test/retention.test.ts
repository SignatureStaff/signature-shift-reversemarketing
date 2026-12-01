import { describe, expect, it } from "vitest";
import { candidateStorageObjects, retentionDeadline, retentionStatus } from "@/lib/retention";

const created = Date.parse("2025-12-01T02:00:00Z");
describe("12-month retention", () => {
  it("sets the deadline 12 calendar months after the candidate was added", () => {
    expect(new Date(retentionDeadline(created)).toISOString()).toBe("2026-12-01T02:00:00.000Z");
    expect(new Date(retentionDeadline(Date.parse("2024-02-29T00:00:00Z"))).toISOString()).toBe("2025-02-28T00:00:00.000Z");
  });
  it("is quiet until 30 days before the deadline, then flags it", () => {
    expect(retentionStatus(created, false, Date.parse("2026-10-31T00:00:00Z")).state).toBe("ok");
    expect(retentionStatus(created, false, Date.parse("2026-11-02T00:00:00Z")).state).toBe("due-soon");
    expect(retentionStatus(created, false, Date.parse("2026-12-01T02:00:00Z")).state).toBe("overdue");
  });
  it("never flags a placed candidate", () => {
    expect(retentionStatus(created, true, Date.parse("2027-06-01T00:00:00Z")).state).toBe("placed");
  });
});
describe("files removed on delete", () => {
  it("removes a recruiter-uploaded resume from the resumes bucket", () => {
    expect(candidateStorageObjects({ resume_path: "abc/cv.pdf", source: "recruiter_uploaded" }, [])).toEqual({ resumes: ["abc/cv.pdf"] });
  });
  it("removes every registration file once, without guessing a resumes path for self-registered CVs", () => {
    const files = [
      { bucket: "candidate-registration-documents", path: "h/cv.pdf" },
      { bucket: "candidate-registration-videos", path: "h/video-1.webm" },
      { bucket: "candidate-registration-videos", path: "h/video-1.webm" },
    ];
    expect(candidateStorageObjects({ resume_path: "h/cv.pdf", source: "self_registered" }, files)).toEqual({
      "candidate-registration-documents": ["h/cv.pdf"],
      "candidate-registration-videos": ["h/video-1.webm"],
    });
  });
  it("handles a candidate with no files", () => {
    expect(candidateStorageObjects({ resume_path: null }, [])).toEqual({});
  });
});
