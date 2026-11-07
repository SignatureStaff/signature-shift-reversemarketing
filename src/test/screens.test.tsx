// Screen tests: test 21 (no "zrec" in any rendered screen, text, CSV or error state),
// plus the UI halves of tests 17 and 20 and the sender rule.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { AppProvider } from "@/lib/app/context";
import { Shell } from "@/components/app/Shell";
import { ShiftsScreen } from "@/components/app/ShiftsScreen";
import { ShiftDetailScreen } from "@/components/app/ShiftDetailScreen";
import { OffersScreen } from "@/components/app/OffersScreen";
import { AuditScreen } from "@/components/app/AuditScreen";
import { DataStatusScreen } from "@/components/app/DataStatusScreen";
import { SettingsScreen } from "@/components/app/SettingsScreen";
import { canCopyTexts, shiftList, type AppData } from "@/lib/app/model";
import { DEMO_USERS } from "@/lib/app/demo";
import type { MemoryStore } from "@/lib/sync/store";
import { demo, view, WEEK_HOURS } from "./helpers";

function Detail() {
  const { jobId } = useParams({ strict: false }) as { jobId: string };
  return <ShiftDetailScreen jobId={jobId} />;
}

async function renderAt(path: string, data: AppData, store: MemoryStore, userId = "u-jack") {
  const root = createRootRoute({
    component: () => (
      <AppProvider initial={{ data, store, userId }}>
        <Shell>
          <Outlet />
        </Shell>
      </AppProvider>
    ),
  });
  const tree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: "/", component: ShiftsScreen }),
    createRoute({ getParentRoute: () => root, path: "/shifts/$jobId", component: Detail }),
    createRoute({ getParentRoute: () => root, path: "/offers", component: OffersScreen }),
    createRoute({ getParentRoute: () => root, path: "/audit", component: AuditScreen }),
    createRoute({ getParentRoute: () => root, path: "/data", component: DataStatusScreen }),
    createRoute({ getParentRoute: () => root, path: "/settings", component: SettingsScreen }),
  ]);
  const router = createRouter({ routeTree: tree, history: createMemoryHistory({ initialEntries: [path] }) });
  const r = render(<RouterProvider router={router as never} />);
  await screen.findByText("Shift Matcher");
  return r;
}

const writeText = vi.fn(async (_t: string) => {});
beforeEach(() => {
  cleanup();
  writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

describe("Test 21: no 'zrec' anywhere staff or clients could see", () => {
  it("every screen, every shift (all lists open), texts and error states", async () => {
    const { data, store } = await demo();
    // An error message from the source that mentions the old name must be scrubbed before display.
    data.runs.push({
      id: "run-x",
      source: "staff",
      started_at: new Date(data.now + 1000).toISOString(),
      finished_at: new Date(data.now + 2000).toISOString(),
      rows_read: 0,
      ok: false,
      error: "zrec API timed out",
    });
    data.offers.push({ id: "o1", job_id: "J1001", worker_id: "W-KIT", offered_by: "Jack", offered_at: new Date(data.now).toISOString(), status: "offered" });
    data.shifts.push({ ...data.shifts[0]!, job_id: "J-FILLED", status: "FILLED" });

    const paths = ["/", "/offers", "/audit", "/data", "/settings", "/shifts/J-FILLED", "/shifts/NOPE"];
    for (const g of shiftList(data, WEEK_HOURS).groups) paths.push(`/shifts/${g.key}`);
    let checked = 0;
    for (const userId of ["u-jack", "u-gary"]) {
      for (const p of paths) {
        const { container, unmount } = await renderAt(p, data, store, userId);
        for (const b of screen.queryAllByRole("button", { name: /^(Show all|Not eligible)/ })) fireEvent.click(b);
        const search = screen.queryByLabelText(/Search a worker/);
        if (search) {
          fireEvent.change(search, { target: { value: "ki" } });
          const first = screen.queryAllByRole("button").find((b) => /Kit/.test(b.textContent ?? ""));
          if (first) fireEvent.click(first);
        }
        expect(container.innerHTML).not.toMatch(/zrec/i);
        expect(document.title).not.toMatch(/zrec/i);
        checked++;
        unmount();
      }
    }
    expect(checked).toBeGreaterThan(20);
    // The scrubbed error is shown on Data status.
    const { container } = await renderAt("/data", data, store);
    expect(container.innerHTML).toMatch(/the Signature Staff App API timed out/);
  }, 60_000);
});

describe("Test 20 (UI): Recruit copy has working Copy buttons", () => {
  it("copies the Boolean string and the job brief", async () => {
    const { data, store } = await demo();
    const v = view(data, "J1002");
    await renderAt("/shifts/J1002", data, store);
    expect(screen.getByTestId("boolean").textContent).toContain("Townsville");
    fireEvent.click(screen.getByRole("button", { name: "Copy search" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(v.booleanSearch));
    fireEvent.click(screen.getByRole("button", { name: "Copy brief" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(v.jobBrief));
  });
});

describe("Test 17 (UI): Show all and offering the 12th", () => {
  it("shows 10, then Show all (14), and the 12th can be ticked Offered", async () => {
    const { data, store } = await demo();
    await renderAt("/shifts/J1010", data, store);
    expect(screen.getByTestId("pool-line").textContent).toMatch(/^14 approved Chef de Partie staff/);
    expect(screen.getAllByTestId("ready-card")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Show all (14)" }));
    const cards = screen.getAllByTestId("ready-card");
    expect(cards).toHaveLength(14);
    const twelfth = cards[11]!;
    expect(twelfth.textContent).toMatch(/^12\./);
    const box = twelfth.querySelector("input[type=checkbox]") as HTMLInputElement;
    fireEvent.click(box);
    await waitFor(() => expect((screen.getAllByTestId("ready-card")[11]!.querySelector("input") as HTMLInputElement).checked).toBe(true));
  });
});

describe("Sender rule", () => {
  it("demo: Jack, Stacey and Gary can copy staff texts; Recruit Assist can't", async () => {
    const { data, store } = await demo();
    await renderAt("/shifts/J1004", data, store, "u-gary");
    expect(screen.getAllByRole("button", { name: "Copy" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Download texts/ })).toBeTruthy();
    cleanup();
    await renderAt("/shifts/J1004", data, store, "u-recruit");
    expect(screen.queryAllByRole("button", { name: "Copy" })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Download texts/ })).toBeNull();
    expect(screen.getByText(/Only senders \(Jack, Stacey and Lorena\) can copy staff texts/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy search" })).toBeTruthy(); // Recruit copy is for everyone
  });
  it("live data: only senders can copy", () => {
    const user = (id: string) => DEMO_USERS.find((u) => u.id === id)!;
    const live = { signature: "live" as const, jobadder: "off" as const };
    const demoModes = { signature: "demo" as const, jobadder: "off" as const };
    expect(canCopyTexts(user("u-jack"), live)).toBe(true);
    expect(canCopyTexts(user("u-stacey"), live)).toBe(true);
    expect(canCopyTexts(user("u-gary"), live)).toBe(false);
    expect(canCopyTexts(user("u-recruit"), live)).toBe(false);
    expect(canCopyTexts(user("u-gary"), demoModes)).toBe(true);
  });
  it("Gary can't open admin pages", async () => {
    const { data, store } = await demo();
    await renderAt("/settings", data, store, "u-gary");
    expect(screen.getByText(/Only admins can open this page/)).toBeTruthy();
  });
});

describe("Shifts screen and filled shifts", () => {
  it("shows chips: region, Short N, pool count; labour shifts listed, none hidden", async () => {
    const { data, store } = await demo();
    await renderAt("/", data, store);
    fireEvent.click(screen.getByRole("button", { name: "Next 7 days" }));
    expect(screen.getAllByText("Short 2").length).toBeGreaterThan(0);
    expect(screen.queryByText(/labour shifts? hidden/)).toBeNull();
    expect(screen.getAllByText("Labourer").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\d+ ready/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Venue region unknown").length).toBe(1);
  });
  it("a filled shift's page says it's filled", async () => {
    const { data, store } = await demo();
    data.shifts = data.shifts.map((s) => (s.job_id === "J1001" ? { ...s, status: "FILLED" } : s));
    await renderAt("/shifts/J1001", data, store);
    expect(screen.getByText(/This shift has been filled in the Signature Staff App/)).toBeTruthy();
  });
});

describe("Tap to text", () => {
  it("builds an sms: link with the number in To and the draft as the body", async () => {
    const { smsHref, smsNumber } = await import("@/lib/domain/texts");
    expect(smsNumber("0400 000 021")).toBe("+61400000021");
    expect(smsNumber("+61 400 000 021")).toBe("+61400000021");
    expect(smsNumber("61400000021")).toBe("+61400000021");
    expect(smsNumber("")).toBeNull();
    expect(smsNumber(null)).toBeNull();
    const href = smsHref("0400 000 021", "Hi Elsie, it's Signature Staff. Shift at 6:00am–2:00pm? Reply YES & we'll confirm.");
    expect(href).toMatch(/^sms:\+61400000021\?&body=/);
    expect(decodeURIComponent(href!.split("&body=")[1]!)).toBe(
      "Hi Elsie, it's Signature Staff. Shift at 6:00am–2:00pm? Reply YES & we'll confirm.",
    );
    expect(decodeURIComponent(smsHref("0400 000 021", "from zrec")!.split("&body=")[1]!)).not.toMatch(/zrec/i);
  });

  it("each card a sender can copy has a Text link with that worker's number and draft; it sends nothing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { data, store } = await demo();
    const v = view(data, "J1009");
    await renderAt("/shifts/J1009", data, store, "u-stacey");
    const links = screen.getAllByTestId("sms-link") as HTMLAnchorElement[];
    const cardsWithPhone = [...v.evaluation.ready, ...v.evaluation.unknown, ...v.evaluation.onboarding].filter((c) => c.phone && c.text);
    expect(cardsWithPhone.length).toBeLessThanOrEqual(data.settings.top_ready);
    expect(links).toHaveLength(cardsWithPhone.length);
    const first = v.evaluation.ready[0]!;
    const link = screen.getByRole("link", { name: `Text ${first.name}` }) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`sms:+61${first.phone!.replace(/\D/g, "").slice(1)}?&body=${encodeURIComponent(first.text!)}`);
    expect(link.className).not.toMatch(/hidden/); // shown on every device; Copy stays too
    expect(screen.getAllByRole("button", { name: "Copy" }).length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("no Text link for people who can't copy texts, or for a card with no phone", async () => {
    const { data, store } = await demo();
    await renderAt("/shifts/J1004", data, store, "u-recruit");
    expect(screen.queryAllByTestId("sms-link")).toHaveLength(0);
    cleanup();
    const noPhone = { ...data, workers: data.workers.map((w) => ({ ...w, phone: null })) };
    await renderAt("/shifts/J1004", noPhone, store, "u-jack");
    expect(screen.queryAllByTestId("sms-link")).toHaveLength(0);
    expect(screen.getAllByRole("button", { name: "Copy" }).length).toBeGreaterThan(0);
  });
});
