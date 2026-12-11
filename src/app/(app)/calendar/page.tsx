import type { Metadata } from "next";
import { CalendarToolbar } from "@/components/calendar/calendar-toolbar";
import { DayView } from "@/components/calendar/day-view";
import { LiveChanges } from "@/components/calendar/live-changes";
import { AgentDot, agentMarks } from "@/components/calendar/viewing-card";
import { WeekView } from "@/components/calendar/week-view";
import { LiveRefresh } from "@/components/live-refresh";
import { NoticeMessage } from "@/components/notice-message";
import { requireUser } from "@/lib/auth/current-user";
import {
  groupByCell,
  halfHourSlots,
  readCalendarParams,
  readNotice,
  weekDates,
  type CalendarView,
} from "@/lib/calendar/calendar";
import { viewingVersions } from "@/lib/calendar/live-changes";
import { viewingsBetween, visibleAgents } from "@/lib/data/viewings";
import { ukDayRange, ukToday } from "@/lib/time/uk-time";

export const metadata: Metadata = { title: "Calendar · Viewing Scheduler" };

/**
 * Admins (whole agency, with an agent filter) and agents (own diary).
 * Landlords are sent to /viewings. The state lives in the URL:
 * ?view=day|week&date=YYYY-MM-DD&agent=<id>. Without a view, phones show
 * the day and larger screens the week (both are rendered; CSS picks one).
 */
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requireUser(["admin", "agent"]);
  const today = ukToday();
  const agents = user.role === "admin" ? await visibleAgents() : [];
  const params = await searchParams;
  const state = readCalendarParams(params, today, agents.map((a) => a.id));
  const notice = readNotice(params);

  // One query for the whole Monday–Sunday week; the day view uses its part.
  const dates = weekDates(state.date);
  const { from, to } = ukDayRange(dates[0], 7);
  const viewings = await viewingsBetween(user, from, to, state.agentId);

  const slots = halfHourSlots(viewings);
  const cells = groupByCell(viewings);
  const showAgent = user.role === "admin" && !state.agentId;
  const marks = agentMarks(agents.map((a) => a.id));

  const toolbar = (view: CalendarView) => (
    <CalendarToolbar
      view={view}
      date={state.date}
      today={today}
      agentId={state.agentId}
      agents={agents}
      urlView={state.view}
    />
  );
  const day = (
    <DayView
      date={state.date}
      slots={slots}
      cells={cells}
      showAgent={showAgent}
      marks={marks}
      agentId={state.agentId}
    />
  );
  const week = (
    <WeekView
      dates={dates}
      slots={slots}
      cells={cells}
      viewings={viewings}
      today={today}
      agentId={state.agentId}
      showAgent={showAgent}
      marks={marks}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="rise flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl sm:text-[2.5rem] sm:leading-tight">{user.role === "admin" ? "Agency viewings" : "My viewings"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">All times are UK time.</p>
        </div>
        <LiveRefresh />
        {/* A new key for other dates, view or agent: only live changes are marked, not navigation. */}
        <LiveChanges key={`${state.view}|${state.date}|${state.agentId}`} versions={viewingVersions(viewings)} />
      </div>
      {showAgent && agents.length > 0 && (
        // Key for the initials squares on the viewings (the full name is also in each viewing's description).
        <ul aria-label="Agents" className="rise flex flex-wrap gap-2 text-sm" style={{ "--i": 1 } as React.CSSProperties}>
          {agents.map((a) => (
            <li key={a.id} className="flex h-8 items-center gap-2 rounded-full border bg-card px-3 shadow-soft">
              <AgentDot style={marks[a.id]} />
              {a.fullName}
            </li>
          ))}
        </ul>
      )}
      {notice && <NoticeMessage notice={notice} />}
      <div className="rise flex flex-col gap-4" style={{ "--i": 2 } as React.CSSProperties}>
      {state.view === null ? (
        <>
          <div className="flex flex-col gap-4 md:hidden">
            {toolbar("day")}
            {day}
          </div>
          <div className="hidden flex-col gap-4 md:flex">
            {toolbar("week")}
            {week}
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-4">
          {toolbar(state.view)}
          {state.view === "day" ? day : week}
        </div>
      )}
      </div>
    </div>
  );
}
