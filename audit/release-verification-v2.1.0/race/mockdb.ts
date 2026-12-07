export const DATA_VERSION = 1;
export const ctl = (globalThis as any).ctl = { fail: false, failIds: new Set<string>(), delays: {} as Record<string, number>, delay: 30, store: new Map<string, any>(), calls: [] as string[] };
const wait = (id?: string) => new Promise((r) => setTimeout(r, (ctl as any).seq?.length ? (ctl as any).seq.shift() : (ctl.delays[id as string] ?? ctl.delay)));
async function w(store: string, rows: any[]) { await wait(rows[0]?.id); if (ctl.fail || rows.some((r) => ctl.failIds.has(r.id))) throw Object.assign(new Error('QuotaExceededError'), { name: 'QuotaExceededError' }); for (const r of rows) { ctl.store.set(store + ':' + r.id, r); ctl.calls.push(store + ':' + r.id); } }
export const put = (s: string, r: any) => w(s, [r]);
export const putMany = (s: string, rs: any[]) => w(s, rs);
export const del = async () => {}; export const delMany = async () => {};
export const get = async () => undefined; export const getAll = async () => [];
export const describeWriteError = (e: any) => String(e?.name);
export const setDbProblemHandler = () => {};
