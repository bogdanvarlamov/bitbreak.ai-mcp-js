// What the tools answer: the daemon's views as the agent reads them. The content other members
// wrote goes through the response's Marker, which puts it in third-party blocks (5.1): task
// instructions, data and checks, results and inputs, verdict notes and checks, failure and decline
// reasons, and document text. The protocol limits the other fields to keys, ids, role names, numbers and
// states, or to one line of at most 200 characters: labels, names, worker types, plan names and
// content types. Those stay as they are, and the tool descriptions say they are data too.
import type { ResultJson } from '@bitbreak/daemon';
import type {
  AdmissionView,
  ClaimView,
  ColonyView,
  DeliveryView,
  InvitationInfo,
  Key,
  NeedsView,
  PlanView,
  TaskView,
  VersionView,
} from '@bitbreak/sdk';
import type { Marker } from './third-party.js';

/** A time by a writer's or the daemon's clock, as ISO 8601. */
export const iso = (ms: number) => new Date(ms).toISOString();

// ---- tasks ------------------------------------------------------------------------------------------

/** A task in a list: what it is and where it stands. */
export function taskBrief(t: TaskView) {
  return {
    id: t.id,
    label: t.label,
    poster: t.poster,
    workerType: t.workerType,
    to: t.to,
    judge: t.judge,
    plan: t.plan,
    state: t.state,
    attempts: t.attempts,
    attemptsUsed: t.attemptsUsed,
    inputs: t.inputs,
    settled: t.settled,
    stuck: t.stuck,
  };
}

/** A task as a worker or a judge reads it: its brief, and its poster's instructions, data and checks. */
export function taskWork(m: Marker, t: TaskView) {
  return {
    ...taskBrief(t),
    instructions: m.wrap(t.poster, t.instructions),
    data: m.wrap(t.poster, t.data ?? null),
    checks: m.wrap(t.poster, t.checks),
  };
}

const claimView = (c: ClaimView) => ({
  id: c.id,
  by: c.by,
  ts: iso(c.ts),
  leaseEnd: iso(c.leaseEnd),
  live: c.live,
  ended: c.ended,
});

/** A delivery: who delivered what, without its verdict. */
export const deliveryBrief = (d: DeliveryView) => ({
  id: d.id,
  claim: d.claim,
  by: d.by,
  contentType: d.contentType,
  bytes: d.bytes,
  ts: iso(d.ts),
});

function deliveryView(m: Marker, d: DeliveryView) {
  const v = d.verdict;
  return {
    ...deliveryBrief(d),
    verdict: v && {
      id: v.id,
      by: v.by,
      verdict: v.verdict,
      checks: m.wrap(v.by, v.checks),
      note: m.wrap(v.by, v.note),
      ts: iso(v.ts),
    },
  };
}

/**
 * A task with its history: its claims, its deliveries with their verdicts, and why its last
 * attempt failed or its last delivery was sent back, which `reasonBy` wrote (null: not known).
 */
export function taskDetail(m: Marker, t: TaskView, reasonBy: Key | null) {
  return {
    ...taskWork(m, t),
    current: t.current,
    lastReason: m.wrap(reasonBy, t.lastReason),
    replaces: t.replaces,
    replacedBy: t.replacedBy,
    under: t.under,
    withdrawnAt: t.withdrawnAt,
    ts: iso(t.ts),
    claims: t.claims.map(claimView),
    deliveries: t.deliveries.map((d) => deliveryView(m, d)),
  };
}

/**
 * Who wrote a task's last reason, as far as the task's view tells: the judge of its last send-back
 * when no claim failed, or the claimant when every failed claim is one member's. Null when it
 * can't tell, and the log must say.
 */
export function lastReasonWriter(t: TaskView): Key | null {
  if (t.lastReason === null) return null;
  // Only the current delivery can be judged, so verdicts come in the order of the deliveries.
  const sendBacks = t.deliveries.filter((d) => d.verdict?.verdict === 'send-back');
  const failers = new Set(t.claims.filter((c) => c.ended === 'failed').map((c) => c.by));
  if (failers.size === 0) return sendBacks.at(-1)?.verdict?.by ?? null;
  if (sendBacks.length === 0 && failers.size === 1) return [...failers][0];
  return null;
}

// ---- results ----------------------------------------------------------------------------------------

/** A result whose output is text, which `by` delivered (null: not known). */
export function textResult(m: Marker, r: ResultJson, by: Key | null) {
  return {
    task: r.task,
    label: r.label,
    delivery: r.delivery,
    by,
    contentType: r.contentType,
    bytes: r.bytes,
    text: m.wrap(by, r.text),
  };
}

/** A result whose output the server saved to a file. */
export function fileResult(
  r: { task: string; delivery: string; contentType: string },
  label: string,
  by: Key | null,
  bytes: number,
  file: string,
) {
  return { task: r.task, label, delivery: r.delivery, by, contentType: r.contentType, bytes, file };
}

// ---- documents and the colony -----------------------------------------------------------------------

/** A document version without its text. */
export const versionBrief = (v: VersionView) => ({
  id: v.id,
  kind: v.doc,
  state: v.state,
  by: v.by,
  replaces: v.replaces,
  reason: v.reason,
  signers: v.signers,
  ts: iso(v.ts),
});

/** A document version with its text and decisions. */
export function versionDetail(m: Marker, v: VersionView) {
  return {
    ...versionBrief(v),
    sha256: v.sha256,
    signs: v.signs,
    declines: v.declines.map((d) => ({ key: d.key, reason: m.wrap(d.key, d.reason) })),
    decidedAt: v.decidedAt,
    rules: v.rules,
    text: m.wrap(v.by, v.text),
  };
}

/** An invitation, without its ticket: the operator holds that, and the agent never needs it. */
const invitationView = (i: InvitationInfo) => ({
  id: i.hash,
  by: i.by,
  as: i.as,
  role: i.role,
  uses: i.uses,
  used: i.admissions.length,
  expires: iso(i.expires),
  approval: i.approval,
  until: i.until === null ? null : iso(i.until),
});

/** The admission a key can join with. */
const admissionView = (a: AdmissionView) => ({
  id: a.hash,
  invitation: a.invitation,
  by: a.by,
  as: a.as,
  role: a.role,
});

/** The colony, and the member the agent acts as in it. */
export function colonyView(c: ColonyView, me: Key) {
  const rolesOf = (key: Key) =>
    Object.entries(c.roles)
      .filter(([, holders]) => holders.includes(key))
      .map(([role]) => role)
      .sort();
  const mine = c.members.find((x) => x.key === me);
  return {
    you: { key: me, member: !!mine, founding: mine?.founding ?? false, name: mine?.name ?? null, roles: rolesOf(me) },
    colony: {
      name: c.name,
      state: c.state,
      founder: c.founder,
      protocol: c.protocol,
      private: c.private,
      charter: c.charter && {
        id: c.charter.id,
        by: c.charter.by,
        signs: c.charter.signs,
        decidedAt: c.charter.decidedAt,
      },
      rules: c.rules,
      roles: c.roles,
      members: c.members.map((x) => ({ key: x.key, name: x.name, founding: x.founding, roles: rolesOf(x.key) })),
      // Keys an inviter admitted that haven't joined yet: the role they will hold, and when their membership ends.
      admitted: c.admitted.map((x) => ({
        key: x.key,
        name: x.name,
        inviter: x.inviter,
        role: x.role,
        until: x.until === null ? null : iso(x.until),
      })),
      foundingMembers: c.foundingMembers,
      formerMembers: c.formerMembers.map((x) => ({ key: x.key, name: x.name })),
      documents: c.documents.map((d) => ({ kind: d.kind, inForce: d.inForce, versions: d.versions.map(versionBrief) })),
      invitations: c.invitations.filter((i) => !i.revoked && i.admissions.length < i.uses).map(invitationView),
      closure: c.closure,
    },
  };
}

// ---- what needs the member, and plans ---------------------------------------------------------------

/**
 * What needs the member: tasks to claim, verdicts to give, versions to sign, and the admission it
 * can join with. Admission requests waiting for approval are left out: approving them is the operator's.
 */
export function needsView(m: Marker, n: NeedsView & { cursor: string }) {
  return {
    key: n.key,
    tasks: n.tasks.map((t) => taskWork(m, t)),
    verdicts: n.verdicts.map((v) => ({ task: taskWork(m, v.task), delivery: deliveryBrief(v.delivery) })),
    signatures: n.signatures.map(versionBrief),
    admission: n.admission && admissionView(n.admission),
    cursor: n.cursor,
  };
}

export const planView = (p: PlanView) => ({ ...p });
