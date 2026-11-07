// JobAdder import mode. Made-up sample file only (src/test/fixtures/jobadder-sample.csv):
// a Do Not Contact row, a non-QLD row, a mobile already in the Signature Staff App,
// an unmatched role, and every discarded column filled with "DISCARD" values.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { AppProvider } from "@/lib/app/context";
import { Shell } from "@/components/app/Shell";
import { DataStatusScreen } from "@/components/app/DataStatusScreen";
import { withJobAdderImport, type AppData } from "@/lib/app/model";
import { getJobAdderAdapter } from "@/lib/adapters/jobadder";
import {
  KEPT_COLUMNS,
  PLACED_TEMP_LABEL,
  appMobileKeys,
  buildLeads,
  exportAgeDays,
  keepColumns,
  matchFamilies,
  mobileKey,
  statusDecision,
  type JobAdderImport,
} from "@/lib/jobadder/import";
import { parseCsv, parseXlsx, readTable, ImportFileError } from "@/lib/jobadder/table";
import { DEFAULT_ROLE_KEYWORDS, defaultSettings, parseModes } from "@/lib/domain/types";
import type { MemoryStore } from "@/lib/sync/store";
import { byName, demo, view } from "./helpers";

const SAMPLE = readFileSync(resolve(__dirname, "fixtures/jobadder-sample.csv"), "utf8");
const settings = defaultSettings();

async function sampleLeads(over: Partial<typeof settings> = {}) {
  const { data } = await demo();
  const rows = keepColumns(parseCsv(SAMPLE));
  return { data, ...buildLeads(rows, { appMobiles: appMobileKeys(data.workers), settings: { ...settings, ...over } }) };
}

function asImport(leads: JobAdderImport["leads"], preview: JobAdderImport["preview"], exported = "2026-11-02T00:00:00.000Z"): JobAdderImport {
  return { leads, preview, exported_at: exported, imported_at: "2026-11-04T02:00:00.000Z", imported_by: "Jack" };
}

describe("reading the export", () => {
  it("parses CSV with quotes, commas and doubled quotes", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
    ]);
  });

  it("keeps only the agreed columns; email, address, DOB, emergency, salaries and notes never leave the file", () => {
    const rows = keepColumns(parseCsv(SAMPLE));
    expect(rows).toHaveLength(12);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual([...KEPT_COLUMNS].sort());
    expect(JSON.stringify(rows)).not.toMatch(/DISCARD|example\.com|1990-01-01/);
    expect(rows[0]!.work_rights).toBe("Australian Citizen");
  });

  it("rejects a file that isn't a Candidates export, without echoing its contents", () => {
    expect(() => keepColumns(parseCsv("Name,Secret\nSomeone,private-value\n"))).toThrow(ImportFileError);
    try {
      keepColumns(parseCsv("Name,Secret\nSomeone,private-value\n"));
    } catch (e) {
      expect((e as Error).message).toMatch(/Missing columns: Candidate ID, First Name, Status/);
      expect((e as Error).message).not.toMatch(/private-value|Someone/);
    }
  });

  it("refuses other file types", async () => {
    await expect(readTable(new File(["x"], "export.pdf"))).rejects.toThrow(/\.csv or \.xlsx/);
  });
});

describe("filtering rules", () => {
  it("preview counts for the sample file", async () => {
    const { preview } = await sampleLeads();
    expect(preview).toEqual({
      rowsRead: 12,
      qldLeads: 5,
      skippedInApp: 1,
      skippedStatus: 5,
      skippedDoNotContact: 1,
      skippedNonQld: 1,
      skippedNoId: 0,
      noRoleMatched: 1,
    });
  });

  it("never imports Do Not Contact, even with Inactive switched on", async () => {
    const { leads, preview } = await sampleLeads({ jobadder_include_inactive: true });
    expect(leads.map((l) => l.candidate_id)).not.toContain("JA1004");
    expect(JSON.stringify(leads)).not.toMatch(/Tarrant/);
    expect(preview.skippedDoNotContact).toBe(1);
    expect(leads.map((l) => l.candidate_id)).toContain("JA1008"); // Inactive, only with the setting on
  });

  it("status rules", () => {
    expect(statusDecision("Active", false)).toEqual({ keep: true, label: "Active" });
    expect(statusDecision("Active – Interviewing", false)).toEqual({ keep: true, label: "Active - Interviewing" });
    expect(statusDecision("Placed (Temp)", false)).toEqual({ keep: true, label: PLACED_TEMP_LABEL });
    expect(statusDecision("Inactive", false).keep).toBe(false);
    expect(statusDecision("Inactive", true).keep).toBe(true);
    for (const s of ["Under offer", "Placed (Perm)", "Placed (Contract)"]) expect(statusDecision(s, true).keep).toBe(false);
    expect(statusDecision("Do Not Contact", true)).toEqual({ keep: false, doNotContact: true });
  });

  it("skips non-Queensland and app duplicates (mobile compared without +61, 0 or spaces)", async () => {
    const { leads } = await sampleLeads();
    const ids = leads.map((l) => l.candidate_id);
    expect(ids).not.toContain("JA1005"); // NSW
    expect(ids).not.toContain("JA1006"); // +61 400 000 001 = a demo worker's 0400 000 001
    expect(mobileKey("+61 400 000 001")).toBe(mobileKey("0400 000 001"));
  });

  it("maps roles by keyword, falls back to Current Position, keeps the candidate's own text", async () => {
    const { leads } = await sampleLeads();
    const get = (id: string) => leads.find((l) => l.candidate_id === id)!;
    expect(get("JA1001").role_families).toEqual(["chef"]);
    expect(get("JA1002").role_families).toEqual(["housekeeping"]);
    expect(get("JA1002").mobile).toBe("0400 900 102"); // Phone used when Mobile is blank
    expect(get("JA1003").role_families).toEqual(["steward"]); // from Current Position
    expect(get("JA1003").ideal_position).toBe("");
    expect(get("JA1003").status_label).toBe(PLACED_TEMP_LABEL);
    expect(get("JA1007").role_families).toEqual([]); // Gardener → role unknown
    expect(get("JA1011").region).toBe("Port Douglas"); // Mossman suburb, no postcode
    expect(get("JA1002").work_rights).toBe("Working holiday visa");
    expect(matchFamilies("Bar attendant / barista", DEFAULT_ROLE_KEYWORDS)).toEqual(["fnb"]);
    expect(matchFamilies("Assistant", DEFAULT_ROLE_KEYWORDS)).toEqual([]);
  });

  it("uses keyword lists edited in Settings", async () => {
    const { leads } = await sampleLeads({ role_keywords: { ...DEFAULT_ROLE_KEYWORDS, labour: "labourer, gardener" } });
    expect(leads.find((l) => l.candidate_id === "JA1007")!.role_families).toEqual(["labour"]);
  });
});

describe("reading .xlsx", () => {
  // Build a tiny .xlsx in memory: shared strings for the header, inline strings and a date serial below.
  async function zip(files: Record<string, string>, deflate: boolean): Promise<Uint8Array> {
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    for (const [name, text] of Object.entries(files)) {
      const raw = enc.encode(text);
      const data = deflate
        ? new Uint8Array(
            await new Response(
              new ReadableStream<BufferSource>({
                start(c) {
                  c.enqueue(raw);
                  c.close();
                },
              }).pipeThrough(new CompressionStream("deflate-raw")),
            ).arrayBuffer(),
          )
        : raw;
      const n = enc.encode(name);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(8, deflate ? 8 : 0, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, raw.length, true);
      local.setUint16(26, n.length, true);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(10, deflate ? 8 : 0, true);
      cd.setUint32(20, data.length, true);
      cd.setUint32(24, raw.length, true);
      cd.setUint16(28, n.length, true);
      cd.setUint32(42, offset, true);
      parts.push(new Uint8Array(local.buffer), n, data);
      central.push(new Uint8Array(cd.buffer), n);
      offset += 30 + n.length + data.length;
    }
    const cdSize = central.reduce((t, b) => t + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, Object.keys(files).length, true);
    end.setUint16(10, Object.keys(files).length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((t, b) => t + b.length, 0));
    let p = 0;
    for (const b of all) {
      out.set(b, p);
      p += b.length;
    }
    return out;
  }
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files = {
    "xl/workbook.xml": `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Candidates" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst ${NS}><si><t>Candidate ID</t></si><si><t>First Name</t></si><si><t>Email</t></si><si><t>Status</t></si><si><t>Postcode</t></si><si><t>Ideal Position</t></si><si><t>Date Updated</t></si></sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet ${NS}><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c><c r="G1" t="s"><v>6</v></c></row>
      <row r="2"><c r="A2" t="inlineStr"><is><t>JA2001</t></is></c><c r="B2" t="inlineStr"><is><t>Ora</t></is></c><c r="C2" t="inlineStr"><is><t>DISCARD@example.com</t></is></c><c r="D2" t="inlineStr"><is><t>Active</t></is></c><c r="E2"><v>4870</v></c><c r="F2" t="inlineStr"><is><t>Barista</t></is></c><c r="G2"><v>45960</v></c></row>
      <row r="3"><c r="A3" t="inlineStr"><is><t>JA2002</t></is></c><c r="B3" t="inlineStr"><is><t>Pia</t></is></c><c r="D3" t="inlineStr"><is><t>Do Not Contact</t></is></c><c r="E3"><v>4870</v></c></row>
    </sheetData></worksheet>`,
  };

  it.each([false, true])("reads the first sheet (deflated: %s)", async (deflate) => {
    const table = await parseXlsx(await zip(files, deflate));
    expect(table[0]).toEqual(["Candidate ID", "First Name", "Email", "Status", "Postcode", "Ideal Position", "Date Updated"]);
    const rows = keepColumns(table);
    expect(JSON.stringify(rows)).not.toMatch(/DISCARD/);
    const { leads, preview } = buildLeads(rows, { appMobiles: new Set(), settings });
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ candidate_id: "JA2001", region: "Cairns", role_families: ["fnb"], date_updated: "2025-10-30" });
    expect(preview.skippedDoNotContact).toBe(1);
  });
});

describe("import mode in the app", () => {
  it("is off by default, and import mode makes no JobAdder API calls", async () => {
    expect(parseModes([]).jobadder).toBe("off");
    expect(parseModes([{ key: "mode_jobadder", value: "import" }]).jobadder).toBe("import");
    expect(getJobAdderAdapter("import")).toBeNull();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { data } = await demo({ jobadder: "import" });
    expect(data.workers.some((w) => w.source === "jobadder")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("leads appear under Needs onboarding on matching shifts, with their own position text", async () => {
    const { data, leads, preview } = await sampleLeads();
    const d = withJobAdderImport({ ...data, modes: { ...data.modes, jobadder: "import" }, jobadderImport: asImport(leads, preview) });

    const pip = byName(view(d, "J1010").evaluation.onboarding, "Pip Marlow"); // PD Chef de Partie
    expect(pip?.steps).toEqual(["Sign up in the Signature Staff App", "Approval by Signature Staff"]);
    expect(pip?.progress).toBe("JobAdder lead (Active) · Ideal position: Chef de Partie");
    expect(pip?.notes).toContain("Work rights: Citizen");
    expect(pip?.text).toMatch(/^Hi Pip, it's Signature Staff\. We have a .+ shift at .+ on .+\.\n\nBelow is the link for our app/);
    expect(pip?.text).toContain("https://apps.apple.com/au/app/signature-staff-workforce/id6756941622");
    expect(pip?.text).toContain("https://play.google.com/store/apps/details?id=com.zrec.signaturestaff.worker.prod.android&hl=en_AU");
    expect(pip?.text).toContain("https://bit.ly/SS_QuickGuide");

    const quinn = byName(view(d, "J1004").evaluation.onboarding, "Quinn Arden"); // Cairns lead on a PD housekeeping shift
    expect(quinn?.notes).toContain("Client pays 2hr travel");
    expect(quinn?.progress).toBe("JobAdder lead (Active - Interviewing) · Ideal position: Housekeeping / room attendant");

    expect(byName(view(d, "J1001").evaluation.onboarding, "Zed Cole")).toBeDefined(); // Mossman steward

    // Role unknown is never on a shift page; leads never reach Ready to book.
    for (const job of ["J1001", "J1004", "J1005", "J1006", "J1009", "J1010"]) {
      const v = view(d, job);
      expect([...v.evaluation.ready, ...v.evaluation.unknown].some((c) => c.worker_id.startsWith("ja-"))).toBe(false);
      expect(v.evaluation.onboarding.some((c) => c.name === "Vic Yorke")).toBe(false);
    }
    expect(view(d, "J1010").evaluation.pool.total).toBe(14); // test 17 unchanged
  });

  it("the import is ignored outside import mode", async () => {
    const { data, leads, preview } = await sampleLeads();
    const d = withJobAdderImport({ ...data, jobadderImport: asImport(leads, preview) });
    expect(d.workers.some((w) => w.worker_id.startsWith("ja-JA"))).toBe(false);
  });

  it("export age", () => {
    expect(exportAgeDays({ exported_at: "2026-10-20T00:00:00.000Z" }, Date.parse("2026-11-04T02:00:00.000Z"))).toBe(15);
  });
});

// ---- Data status upload flow ----

async function renderData(data: AppData, store: MemoryStore) {
  const root = createRootRoute({
    component: () => (
      <AppProvider initial={{ data, store, userId: "u-jack" }}>
        <Shell>
          <Outlet />
        </Shell>
      </AppProvider>
    ),
  });
  const tree = root.addChildren([createRoute({ getParentRoute: () => root, path: "/data", component: DataStatusScreen })]);
  const router = createRouter({ routeTree: tree, history: createMemoryHistory({ initialEntries: ["/data"] }) });
  const r = render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "Data status" });
  return r;
}

describe("Data status: upload, preview, save, replace", () => {
  beforeEach(() => cleanup());

  it("previews the sample file, saves only kept columns, shows export age and nothing goes over the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const consoleSpy = vi.spyOn(console, "log");
    const { data, store } = await demo({ jobadder: "import" });
    const { container } = await renderData(data, store);
    expect(screen.getByText("No JobAdder export imported yet.")).toBeTruthy();

    const file = new File([SAMPLE], "candidates.csv", { type: "text/csv", lastModified: Date.parse("2026-11-03T00:00:00+10:00") });
    fireEvent.change(screen.getByLabelText("JobAdder Candidates export"), { target: { files: [file] } });
    const preview = await screen.findByTestId("import-preview");
    expect(preview.textContent).toMatch(/Rows read12/);
    expect(preview.textContent).toMatch(/Queensland leads to import5/);
    expect(preview.textContent).toMatch(/no role matched.*1/);
    expect(preview.textContent).toMatch(/already in the Signature Staff App.*1/);
    expect(preview.textContent).toMatch(/Skipped by status \(incl\. 1 Do Not Contact\)5/);
    expect(preview.textContent).toMatch(/not in Queensland.*1/);

    fireEvent.click(screen.getByRole("button", { name: "Save 5 leads" }));
    const summary = await screen.findByTestId("import-summary");
    expect(summary.textContent).toMatch(/5 leads \(1 role unknown, not shown on shifts\) · export from 3 Nov 2026 \(1 day old\) · imported by Jack/);
    expect(container.innerHTML).not.toMatch(/DISCARD|example\.com|Tarrant|zrec/i);
    expect(localStorage.getItem("shiftmatch.demo.v1")).toBeNull(); // test provider never persists
    expect(screen.getByText(/JobAdder import from Tue 3 Nov/)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(consoleSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    consoleSpy.mockRestore();
  });

  it("re-import replaces the previous import", async () => {
    const { data, store } = await demo({ jobadder: "import" });
    await renderData(data, store);
    const input = () => screen.getByLabelText("JobAdder Candidates export");
    fireEvent.change(input(), { target: { files: [new File([SAMPLE], "a.csv")] } });
    fireEvent.click(await screen.findByRole("button", { name: "Save 5 leads" }));
    await screen.findByText(/5 leads/);
    const second = "Candidate ID,First Name,Last Name,Mobile,Suburb,State,Postcode,Ideal Position,Status\nJA1001,Pip,Marlow,0400 900 101,Port Douglas,QLD,4877,Sous Chef,Active\n";
    fireEvent.change(input(), { target: { files: [new File([second], "b.csv")] } });
    fireEvent.click(await screen.findByRole("button", { name: "Save 1 leads" }));
    await waitFor(() => expect(screen.getByTestId("import-summary").textContent).toMatch(/^1 leads · export from/));
  });

  it("warns when the saved export is over 14 days old", async () => {
    const { data, store } = await demo({ jobadder: "import" });
    const { leads, preview } = buildLeads(keepColumns(parseCsv(SAMPLE)), { appMobiles: appMobileKeys(data.workers), settings });
    await renderData({ ...data, jobadderImport: asImport(leads, preview, "2026-10-15T00:00:00.000Z") }, store);
    expect(screen.getByTestId("import-summary").textContent).toMatch(/\(20 days old\)/);
    expect(screen.getByText(/This export is 20 days old\. Export a fresh Candidates list from JobAdder/)).toBeTruthy();
    cleanup();
    await renderData({ ...data, jobadderImport: asImport(leads, preview, "2026-10-25T00:00:00.000Z") }, store);
    expect(screen.queryByText(/This export is \d+ days old/)).toBeNull();
  });

  it("a bad file shows a fixed message, not its contents", async () => {
    const { data, store } = await demo({ jobadder: "import" });
    await renderData(data, store);
    fireEvent.change(screen.getByLabelText("JobAdder Candidates export"), {
      target: { files: [new File(["Name,Secret\nSomeone,private-value\n"], "x.csv")] },
    });
    const alert = await screen.findByText(/doesn't look like a JobAdder Candidates export/);
    expect(alert.textContent).not.toMatch(/private-value|Someone/);
  });
});
