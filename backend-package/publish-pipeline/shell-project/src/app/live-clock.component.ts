import { Component, OnDestroy, OnInit } from "@angular/core";

@Component({
  selector: "app-live-clock",
  template: `<span>{{ time }}</span>`,
})
export class LiveClockComponent implements OnInit, OnDestroy {
  time = "";
  private intervalId?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.updateTime();
    this.intervalId = setInterval(() => this.updateTime(), 1000);
  }

  ngOnDestroy(): void {
    if (this.intervalId) clearInterval(this.intervalId);
  }

  private updateTime(): void {
    this.time = new Date().toLocaleTimeString();
  }
}
