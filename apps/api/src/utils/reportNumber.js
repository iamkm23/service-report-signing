'use strict';

// Daily report sequence: one counter per Singapore calendar day (e.g. "report:20261223"),
// so numbering restarts at 01 each day (20261223SR01, 20261223SR02, ... then 20261224SR01).
//
// If a day's counter does not exist yet, it is seeded after the highest report number
// already issued for that day — this covers upgrades from the old global counter and
// any manually deleted counter document.
async function nextSeq({ Counter, Report }, stamp) {
  const key = `report:${stamp}`;
  const existing = await Counter.findById(key);
  if (!existing) {
    const prefix = `${stamp}SR`;
    const dayReports = await Report.find(
      { reportNo: new RegExp(`^${stamp}SR\\d+$`) },
      { reportNo: 1 }
    ).lean();
    let max = 0;
    for (const r of dayReports) {
      const n = parseInt(String(r.reportNo).slice(prefix.length), 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
    try {
      await Counter.create({ _id: key, seq: max });
    } catch (e) {
      // Another request created today's counter first — continue with the atomic increment below.
      if (!e || e.code !== 11000) throw e;
    }
  }
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true });
  return c.seq;
}

module.exports = { nextSeq };
