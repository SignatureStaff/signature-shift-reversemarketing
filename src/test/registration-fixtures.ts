import { ACKNOWLEDGEMENTS, REPRESENTATION_OPTIONS, type Answers, type FileMetadata } from "@/lib/registration.shared";
export const validAnswers: Answers = {
  firstName: "Alex", surname: "Example", email: "alex@example.test", mobile: "0400123456", city: "Cairns", state: "QLD", linkedin: "", heardFrom: "Website",
  professionalSummary: "Head chef with eight years in resort kitchens.",
  idealRoles: "Chef", employmentType: ["Permanent full-time"], workArrangement: ["On-site"], locationFlexibility: ["Local only"], workRights: "Australian citizen",
  noticePeriod: "Two weeks", earliestStart: "2026-12-01", driverLicence: "No", ownVehicle: "No", qualification: "Certificate III", skills: "Menu planning", coreStrengths: "Leadership\nCosting",
  achievement1: "Cut food waste by 20% in six months", achievement2: "Led a team of 12 through a menu relaunch", differentiator: "Calm under pressure",
  dreamCompanies: "Dream Resort", blockedCompanies: "Blocked Hotel Pty Ltd", applications: "", agencies: "", saveMoney: "Reduce waste", makeMoney: "Improve menus", improveProcesses: "Prepare efficiently",
  motivation: "Seeking a larger kitchen", currentPackage: "$70,000 plus superannuation", expectedPackage: "$80,000 plus superannuation", acceptableRange: "$75,000",
  representation: REPRESENTATION_OPTIONS[0] as string, acknowledgements: [...ACKNOWLEDGEMENTS], authoritySignature: "Alex Example",
};
export const validFiles: FileMetadata[] = [1, 2, 3].map(n => ({ slot: `video-${n}`, name: `${n}.mp4`, size: 1000, mime: "video/mp4", duration: 90, type: "video" }));
validFiles.push({ slot: "cv", name: "cv.pdf", size: 1000, mime: "application/pdf", type: "cv" });
