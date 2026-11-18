import type { Answers, FileMetadata } from "@/lib/registration.shared";
export const validAnswers: Answers = {
  firstName: "Alex", surname: "Example", email: "alex@example.test", mobile: "0400123456", city: "Cairns", state: "QLD", linkedin: "", heardFrom: "Website",
  idealRoles: "Chef", employmentType: ["Full-time"], workArrangement: ["On-site"], locationFlexibility: ["Local only"], workRights: "Australian citizen",
  noticePeriod: "Two weeks", earliestStart: "2026-12-01", driverLicence: "No", ownVehicle: "No", qualification: "Certificate III", skills: "Menu planning",
  dreamCompanies: "Dream Resort", blockedCompanies: "Blocked Hotel Pty Ltd", applications: "", agencies: "", saveMoney: "Reduce waste", makeMoney: "Improve menus", improveProcesses: "Prepare efficiently",
  currentPackage: "$70,000 plus superannuation", expectedPackage: "$80,000 plus superannuation", acceptableRange: "$75,000–$85,000",
};
export const validFiles: FileMetadata[] = [1, 2, 3].map(n => ({ slot: `video-${n}`, name: `${n}.mp4`, size: 1000, mime: "video/mp4", duration: 90, type: "video" }));
validFiles.push({ slot: "cv", name: "cv.pdf", size: 1000, mime: "application/pdf", type: "cv" });
