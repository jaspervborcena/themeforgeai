import { AfterViewChecked, Component, ElementRef, OnInit, ViewChild } from "@angular/core";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import { SubmissionService } from "../submission.service";

@Component({
  selector: "app-generated",
  templateUrl: "./generated.component.html",
})
export class GeneratedComponent implements OnInit, AfterViewChecked {
  commandText: string = "";
  selectedTheme: string = "minimal";
  currentMode: "input" | "builder" | "preview" = "input";
  themes: string[] = ["minimal", "corporate"];
  
  components: string[] = [
    "text",
    "button",
    "input",
    "dropdown",
    "list",
    "checkbox",
    "radio",
    "textarea",
    "date-picker",
    "time-picker",
    "clock",
    "table",
    "image",
    "video",
    "link",
    "card",
    "panel",
    "navigation",
    "notification",
    "auth",
  ];

  layouts: string[] = [
    "single-column",
    "two-column",
    "three-column",
    "header-content-footer",
    "card-grid",
    "gallery",
    "form-page",
    "dashboard",
    "hero-section",
    "split-screen",
  ];

  previewContent: SafeHtml = "";
  isLoading: boolean = false;
  errorMessage: string = "";
  draftId: string = "";
  hasDraft: boolean = false;

  @ViewChild("previewContainer", { static: false }) previewContainer!: ElementRef<HTMLDivElement>;

  constructor(
    private submissionService: SubmissionService,
    private sanitizer: DomSanitizer,
    private router: Router
  ) {}

  ngOnInit() {
    this.previewContent = "";
    this.loadDraft();
  }

  ngAfterViewChecked() {
    this.attachPreviewInteractions();
  }

  loadDraft() {
    const savedDraft = localStorage.getItem("formDraft");
    if (savedDraft) {
      const draft = JSON.parse(savedDraft);
      this.commandText = draft.command || "";
      this.selectedTheme = draft.theme || "minimal";
      this.draftId = draft.id || "";
      this.hasDraft = true;
    }
  }

  async onSubmit() {
    if (!this.commandText.trim()) {
      this.errorMessage = "Please enter a command";
      return;
    }

    this.isLoading = true;
    this.errorMessage = "";

    try {
      const result = await this.submissionService.submitCommand(this.commandText, this.selectedTheme);
      this.previewContent = this.sanitizer.bypassSecurityTrustHtml(result);
      this.currentMode = "preview";

      setTimeout(() => this.attachPreviewInteractions(), 0);
      this.saveDraft();
    } catch (error: any) {
      this.errorMessage = error.message || "Failed to process command";
    } finally {
      this.isLoading = false;
    }
  }

  saveDraft() {
    const draftId = this.draftId || `draft_${Date.now()}`;
    const draft = {
      id: draftId,
      command: this.commandText,
      theme: this.selectedTheme,
      html: this.previewContent?.toString() || "",
      mode: this.currentMode,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem("formDraft", JSON.stringify(draft));
    this.draftId = draftId;
    this.hasDraft = true;
  }

  clearDraft() {
    localStorage.removeItem("formDraft");
    this.commandText = "";
    this.selectedTheme = "minimal";
    this.draftId = "";
    this.hasDraft = false;
    this.previewContent = "";
    this.currentMode = "input";
  }

  setMode(mode: "input" | "builder" | "preview") {
    this.currentMode = mode;
  }

  dragStart(event: DragEvent, component: string) {
    (event.dataTransfer as DataTransfer).effectAllowed = "copy";
    (event.dataTransfer as DataTransfer).setData("component", component);
  }

  dragOver(event: DragEvent) {
    event.preventDefault();
    (event.dataTransfer as DataTransfer).dropEffect = "copy";
  }

  drop(event: DragEvent) {
    event.preventDefault();
    const component = (event.dataTransfer as DataTransfer).getData("component");
    this.commandText += (this.commandText ? " + " : "") + component;
  }

  private attachPreviewInteractions() {
    if (!this.previewContainer?.nativeElement) {
      return;
    }

    const container = this.previewContainer.nativeElement;
    const forms = container.querySelectorAll<HTMLFormElement>("form");

    forms.forEach((form) => {
      const boundForm = form as HTMLFormElement & { __bound?: boolean };
      if (boundForm.__bound) {
        return;
      }

      boundForm.__bound = true;
      form.addEventListener("submit", (event) => {
        this.handleGeneratedFormSubmit(event, form);
      });
    });
  }

  private async handleGeneratedFormSubmit(event: Event, form: HTMLFormElement) {
    event.preventDefault();

    const formData = new FormData(form);
    const data: Record<string, any> = {};
    let hasValue = false;

    const entries: Array<{ key: string; value: string | File }> = [];
    formData.forEach((value, key) => {
      entries.push({ key, value: value as string | File });
    });

    for (const entry of entries) {
      if (entry.value instanceof File) {
        const fileData = await this.fileToDataUrl(entry.value);
        data[entry.key] = `${entry.value.name}|${fileData}`;
        hasValue = true;
      } else if (typeof entry.value === "string" && entry.value.trim()) {
        data[entry.key] = entry.value;
        hasValue = true;
      }
    }

    if (!hasValue) {
      this.errorMessage = "Please complete the form before submitting.";
      this.router.navigate(["/fail"]);
      return;
    }

    this.isLoading = true;
    this.errorMessage = "";

    try {
      await firstValueFrom(this.submissionService.submit(this.draftId || "demo-workflow", data));
      localStorage.setItem(
        "lastSubmission",
        JSON.stringify({
          data,
          timestamp: new Date().toISOString(),
          success: true,
        })
      );
      this.router.navigate(["/success"]);
    } catch (error: any) {
      console.error("Form submission failed:", error);
      localStorage.setItem(
        "lastSubmission",
        JSON.stringify({
          data,
          timestamp: new Date().toISOString(),
          success: false,
          error: error.message || "Submission could not be completed",
        })
      );
      this.router.navigate(["/fail"]);
    } finally {
      this.isLoading = false;
    }
  }

  private fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
}
