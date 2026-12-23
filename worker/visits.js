/** Сколько раз за минуту пришли с одного адреса. Адреса живут только в памяти и не дольше минуты. */
export class Visits {
  constructor(limit) {
    this.limit = limit;
    this.counts = new Map();
  }

  isBusy(address) {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== this.minute) this.counts.clear();
    this.minute = minute;
    const count = (this.counts.get(address) ?? 0) + 1;
    this.counts.set(address, count);
    return count > this.limit;
  }
}
