import { DAY_LENGTH_SECONDS } from "@/config/constants";

/** Fine-grained day clock read directly by the lighting frame loop (no React state). */
/** Fine-grained sim clock (sim-seconds) for construction animations etc. */
export const simClock = {
  t: 0,
  reset() {
    this.t = 0;
  },
};

export const dayClock = {
  hours: 9.5,
  day: 1,
  advance(simDt: number) {
    this.hours += (simDt * 24) / DAY_LENGTH_SECONDS;
    while (this.hours >= 24) {
      this.hours -= 24;
      this.day += 1;
    }
  },
  set(hours: number) {
    this.hours = ((hours % 24) + 24) % 24;
  },
  reset() {
    this.hours = 9.5;
    this.day = 1;
  },
};
