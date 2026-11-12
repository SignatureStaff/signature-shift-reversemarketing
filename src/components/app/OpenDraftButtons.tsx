import { useState } from "react";
import { mailtoLink, outlookComposeLink } from "@/lib/emailLinks";
import { btn, btnPrimary, copyText } from "./bits";

export function OpenDraftButtons({ to, subject, body }: { to?: string | null; subject: string; body: string }) {
  const [note, setNote] = useState<string | null>(null);
  const open = async (kind: "outlook" | "mailto") => {
    const link = (kind === "outlook" ? outlookComposeLink : mailtoLink)({ to, subject, body });
    if (link.bodyOmitted) {
      const ok = await copyText(body);
      setNote(ok ? "Body copied, paste it into the email." : "Body too long for the link and couldn't be copied. Use Copy email.");
    } else setNote(null);
    if (kind === "outlook") window.open(link.url, "_blank", "noopener,noreferrer");
    else window.location.href = link.url;
  };
  return (
    <>
      <button type="button" className={`${btnPrimary} hidden sm:inline-flex`} onClick={() => void open("outlook")}>
        Open in Outlook
      </button>
      <button type="button" className={`${btn} sm:hidden`} onClick={() => void open("outlook")}>
        Open in Outlook
      </button>
      <button type="button" className={`${btnPrimary} sm:hidden`} onClick={() => void open("mailto")}>
        Open in email app
      </button>
      <button type="button" className={`${btn} hidden sm:inline-flex`} onClick={() => void open("mailto")}>
        Open in email app
      </button>
      {(!to || note) && (
        <p className="basis-full text-xs text-muted-foreground" role="status">
          {!to && "No email saved for this lead, add it in Outlook. "}
          {note}
        </p>
      )}
    </>
  );
}
