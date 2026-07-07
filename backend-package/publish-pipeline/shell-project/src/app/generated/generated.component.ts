import { AfterViewChecked, Component, ElementRef, OnInit, ViewChild } from "@angular/core";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";
import { SubmissionService } from "../submission.service";

interface WorkflowComponent {
  id: string;
  type: string;
  label?: string;
  content?: string;
  name?: string;
  placeholder?: string;
  required?: boolean;
  options?: string[];
  sortOrder?: number;
  max?: number;
  // POS / media helpers
  image?: string;
  price?: string;
  button?: string;
  columns?: number;
  items?: any[];
  headers?: string[];
  rows?: any[];
  fontSize?: string;
  fontColor?: string;
}

interface WorkflowForm {
  formId: string;
  title: string;
  description?: string;
  date?: string;
  type: "registration" | "success" | "failure" | "dashboard" | "custom";
  visible: boolean;
  components: WorkflowComponent[];
}

interface RedirectConfig {
  success: string;
  failure: string;
  admin?: string;
}

interface WorkflowDraft {
  workflowId: string;
  status: "draft";
  theme: string;
  layout: string;
  components: WorkflowComponent[];
  command: string;
  date?: string;
  forms: WorkflowForm[];
  selectedFormId?: string;
  redirects?: RedirectConfig;
}

@Component({
  selector: "app-generated",
  templateUrl: "./generated.component.html",
})
export class GeneratedComponent implements OnInit, AfterViewChecked {
  commandText: string = "";
  selectedTheme: string = "minimal";
  currentMode: "input" | "builder" | "preview" = "builder";
  themes: string[] = ["minimal", "corporate"];

  components: string[] = [
    "icon",
    "label",
    "span",
    "text",
    "button",
    "input",
    "dropdown",
    "checkbox",
    "radio",
    "textarea",
    "image",
    "card",
    "grid",
    "list",
    "date-picker",
  ];

  layouts: string[] = [
    "single-column",
    "two-column",
    "three-column",
    "form-page",
    "gallery",
    "dashboard",
  ];

  previewContent: SafeHtml = "";
  isLoading: boolean = false;
  errorMessage: string = "";
  draftId: string = "";
  hasDraft: boolean = false;
  projects: Array<{ id: string; title: string; savedAt?: string }> = [];
  projectMenuOpenId: string | null = null;
  workflowDraft: WorkflowDraft = this.createEmptyWorkflow();
  selectedFormId: string = "registration";
  selectedComponentId: string | null = null;
  workflowJsonText: string = "{}";
  workflowView: "designer" | "json" = "designer";
  workflowControlsView: "components" | "layout" | "properties" = "components";
  private dragInsertIndex: number = -1;
  private treeDragIndex: number | null = null;

  @ViewChild("previewContainer", { static: false }) previewContainer!: ElementRef<HTMLDivElement>;

  constructor(
    private submissionService: SubmissionService,
    private sanitizer: DomSanitizer,
    private router: Router
  ) {}

  ngOnInit() {
    this.previewContent = "";
    this.loadProjectsAndDraft();
  }

  ngAfterViewChecked() {
    this.attachPreviewInteractions();
  }

  loadProjectsAndDraft() {
    const mapRaw = localStorage.getItem("formDrafts");
    const map = mapRaw ? JSON.parse(mapRaw) : {};
    this.projects = Object.keys(map).map((k) => ({ id: k, title: map[k].workflowDraft?.workflowId || k, savedAt: map[k].savedAt }));

    // If a single legacy `formDraft` exists, migrate it into formDrafts
    const legacy = localStorage.getItem("formDraft");
    if (legacy) {
      try {
        const parsed = JSON.parse(legacy);
        const id = parsed.id || parsed.workflowDraft?.workflowId || `draft_${Date.now()}`;
        if (!map[id]) {
          map[id] = parsed;
          localStorage.setItem("formDrafts", JSON.stringify(map));
          this.projects.push({ id, title: parsed.workflowDraft?.workflowId || id, savedAt: parsed.savedAt });
        }
        localStorage.removeItem("formDraft");
      } catch {
        // ignore
      }
    }

    this.projectMenuOpenId = null;

    // Load first project if any
    if (this.projects.length > 0) {
      this.selectProject(this.projects[0].id);
      return;
    }

    this.workflowDraft = this.createEmptyWorkflow();
    this.selectedFormId = this.workflowDraft.selectedFormId || "registration";
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
  }

  private selectProject(id: string) {
    const mapRaw = localStorage.getItem("formDrafts");
    const map = mapRaw ? JSON.parse(mapRaw) : {};
    const entry = map[id];
    if (!entry) return;
    const savedWorkflow = entry.workflowDraft ? this.removeRootMetadata(entry.workflowDraft) : null;
    this.workflowDraft = savedWorkflow || this.buildWorkflowFromCommand(this.commandText, this.selectedTheme, id);
    this.commandText = entry.command || this.workflowDraft.command || "";
    this.selectedTheme = entry.theme || this.selectedTheme;
    this.draftId = id;
    this.hasDraft = true;
    this.selectedFormId = this.workflowDraft.selectedFormId || "registration";
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
  }

  async onSubmit() {
    if (!this.commandText.trim()) {
      this.errorMessage = "Please enter a command";
      return;
    }

    this.isLoading = true;
    this.errorMessage = "";

    try {
      let workflow: WorkflowDraft;

      // If the user pasted raw JSON, try to parse it into a workflow directly.
      try {
        const parsed = JSON.parse(this.commandText);
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.components)) {
          // adopt parsed draft (remove any unexpected root metadata)
          const cleaned = this.removeRootMetadata(parsed as any);
          workflow = {
            workflowId: cleaned.workflowId || this.createWorkflowId(),
            status: cleaned.status || "draft",
            theme: cleaned.theme || this.selectedTheme,
            layout: cleaned.layout || "form-page",
            components: Array.isArray(cleaned.components) ? cleaned.components : [],
            command: this.commandText,
            date: cleaned.date || "",
            forms: Array.isArray(cleaned.forms) ? cleaned.forms : this.buildDefaultForms(this.commandText),
            selectedFormId: cleaned.selectedFormId || (Array.isArray(cleaned.forms) && cleaned.forms[0]?.formId) || "registration",
            redirects: cleaned.redirects || { success: "success", failure: "failed", admin: "dashboard" },
          } as WorkflowDraft;
        } else {
          workflow = this.buildWorkflowFromCommand(this.commandText, this.selectedTheme, this.workflowDraft.workflowId || this.createWorkflowId());
        }
      } catch (jsonErr) {
        // Not JSON — fall back to natural language parser
        workflow = this.buildWorkflowFromCommand(this.commandText, this.selectedTheme, this.workflowDraft.workflowId || this.createWorkflowId());
      }
      this.workflowDraft = workflow;
      this.selectedFormId = workflow.selectedFormId || "registration";
      this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
      this.syncPreview();
      this.currentMode = "preview";
      setTimeout(() => this.attachPreviewInteractions(), 0);
    } catch (error: any) {
      this.errorMessage = error.message || "Failed to process command";
    } finally {
      this.isLoading = false;
    }
  }

  saveDraft() {
    const draftId = this.draftId || this.workflowDraft.workflowId || `draft_${Date.now()}`;
    this.draftId = draftId;
    this.workflowDraft.workflowId = draftId;
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);

    const draft = {
      id: draftId,
      command: this.commandText,
      theme: this.selectedTheme,
      workflowDraft: this.workflowDraft,
      html: this.previewContent?.toString() || "",
      mode: this.currentMode,
      savedAt: new Date().toISOString(),
    };

    const map = this.loadDraftsMap();
    map[draftId] = draft;
    localStorage.setItem("formDrafts", JSON.stringify(map));
    localStorage.setItem("formDraft", JSON.stringify(draft));

    this.projects = Object.keys(map).map((k) => ({ id: k, title: map[k].workflowDraft?.workflowId || k, savedAt: map[k].savedAt }));
    this.hasDraft = true;
  }

  deleteDraft() {
    if (this.draftId) {
      this.deleteProject(this.draftId);
      return;
    }

    localStorage.removeItem("formDraft");
    this.resetWorkflowToEmpty();
  }

  deleteProject(projectId: string) {
    const map = this.loadDraftsMap();
    delete map[projectId];
    localStorage.setItem("formDrafts", JSON.stringify(map));

    if (this.draftId === projectId) {
      if (Object.keys(map).length > 0) {
        const nextId = Object.keys(map)[0];
        this.selectProject(nextId);
      } else {
        localStorage.removeItem("formDraft");
        this.resetWorkflowToEmpty();
      }
    }

    this.projects = Object.keys(map).map((k) => ({ id: k, title: map[k].workflowDraft?.workflowId || k, savedAt: map[k].savedAt }));
    if (this.projectMenuOpenId === projectId) {
      this.projectMenuOpenId = null;
    }
  }

  toggleProjectMenu(projectId: string, event: Event) {
    event.stopPropagation();
    this.projectMenuOpenId = this.projectMenuOpenId === projectId ? null : projectId;
  }

  createNewProject() {
    this.draftId = "";
    this.commandText = "";
    this.workflowDraft = this.createEmptyWorkflow();
    this.selectedFormId = this.workflowDraft.selectedFormId || "registration";
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.hasDraft = false;
    this.projectMenuOpenId = null;
    this.syncPreview();
  }

  private resetWorkflowToEmpty() {
    this.draftId = "";
    this.workflowDraft = this.createEmptyWorkflow();
    this.selectedFormId = this.workflowDraft.selectedFormId || "registration";
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.hasDraft = false;
    this.syncPreview();
  }

  private loadDraftsMap(): Record<string, any> {
    const mapRaw = localStorage.getItem("formDrafts");
    return mapRaw ? JSON.parse(mapRaw) : {};
  }

  setMode(mode: "input" | "builder" | "preview") {
    this.currentMode = mode;
    if (mode === "preview") {
      this.syncPreview();
    }
  }

  setSelectedForm(formId: string) {
    this.selectedFormId = formId;
    this.workflowDraft.selectedFormId = formId;
    this.selectedComponentId = null;
    this.workflowControlsView = "properties";
    this.workflowDraft.components = this.getActiveComponents();
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
  }

  setSelectedComponent(component: WorkflowComponent) {
    this.selectedComponentId = component.id;
    this.workflowControlsView = "properties";
  }

  get selectedComponent(): WorkflowComponent | undefined {
    return this.getActiveComponents().find((component) => component.id === this.selectedComponentId);
  }

  updateSelectedComponent<K extends keyof WorkflowComponent>(field: K, value: WorkflowComponent[K]) {
    const activeComponents = this.getActiveComponents();
    const index = activeComponents.findIndex((component) => component.id === this.selectedComponentId);
    if (index < 0) {
      return;
    }

    const updatedComponent = {
      ...activeComponents[index],
      [field]: value,
    } as WorkflowComponent;

    activeComponents[index] = updatedComponent;
    if (field === "sortOrder") {
      activeComponents.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    }

    this.workflowDraft.components = activeComponents;
    this.workflowDraft.forms = this.workflowDraft.forms.map((form) =>
      form.formId === this.selectedFormId ? { ...form, components: activeComponents } : form
    );
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
    this.saveDraft();
  }

  private getActiveForm(): WorkflowForm {
    const form = this.workflowDraft.forms?.find((f) => f.formId === this.selectedFormId);
    return form || this.workflowDraft.forms[0];
  }

  private getActiveComponents(): WorkflowComponent[] {
    return this.getActiveForm()?.components || [];
  }

  dragStart(event: DragEvent, component: string) {
    (event.dataTransfer as DataTransfer).effectAllowed = "copy";
    (event.dataTransfer as DataTransfer).setData("component", component);
  }

  dragOver(event: DragEvent) {
    event.preventDefault();
    (event.dataTransfer as DataTransfer).dropEffect = "copy";
    this.dragInsertIndex = this.getDropIndex(event);
  }

  dragLeave() {
    this.dragInsertIndex = -1;
  }

  drop(event: DragEvent) {
    event.preventDefault();
    const component = (event.dataTransfer as DataTransfer).getData("component");
    if (this.layouts.includes(component)) {
      this.workflowDraft.layout = component;
    } else {
      this.addComponent(component, this.dragInsertIndex >= 0 ? this.dragInsertIndex : this.workflowDraft.components.length);
    }
    this.dragInsertIndex = -1;
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
    this.saveDraft();
  }

  onTreeDragStart(event: DragEvent, index: number) {
    event.stopPropagation();
    (event.dataTransfer as DataTransfer).effectAllowed = "move";
    (event.dataTransfer as DataTransfer).setData("treeIndex", index.toString());
  }

  onTreeDragOver(event: DragEvent, index: number) {
    event.preventDefault();
    event.stopPropagation();
    (event.dataTransfer as DataTransfer).dropEffect = "move";
    this.treeDragIndex = index;
  }

  onTreeDrop(event: DragEvent, index: number) {
    event.preventDefault();
    event.stopPropagation();
    const treeIndex = (event.dataTransfer as DataTransfer).getData("treeIndex");
    const component = (event.dataTransfer as DataTransfer).getData("component");

    if (treeIndex) {
      const fromIndex = Number(treeIndex);
      this.moveComponent(fromIndex, index);
    } else if (component) {
      this.addComponent(component, index);
    }

    this.treeDragIndex = null;
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
    this.saveDraft();
  }

  onTreeDragLeave() {
    this.treeDragIndex = null;
  }

  moveComponent(fromIndex: number, toIndex: number) {
    const components = this.getActiveComponents();
    if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= components.length) {
      return;
    }

    const [moved] = components.splice(fromIndex, 1);
    const adjustedIndex = fromIndex < toIndex ? Math.max(0, toIndex - 1) : toIndex;
    components.splice(adjustedIndex, 0, moved);
    this.reindexComponents();
    this.workflowDraft.components = components;
    this.workflowDraft.forms = this.workflowDraft.forms.map((form) =>
      form.formId === this.selectedFormId ? { ...form, components } : form
    );
  }

  addComponent(type: string, index?: number) {
    const component = this.createComponent(type);
    const activeComponents = this.getActiveComponents();
    const insertIndex = typeof index === "number" ? Math.max(0, Math.min(index, activeComponents.length)) : activeComponents.length;
    activeComponents.splice(insertIndex, 0, component);
    this.reindexComponents();
    this.workflowDraft.components = activeComponents;
    this.workflowDraft.forms = this.workflowDraft.forms.map((form) =>
      form.formId === this.selectedFormId ? { ...form, components: activeComponents } : form
    );
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
    this.saveDraft();
  }

  removeComponent(index: number) {
    const activeComponents = this.getActiveComponents();
    activeComponents.splice(index, 1);
    this.reindexComponents();
    this.workflowDraft.components = activeComponents;
    this.workflowDraft.forms = this.workflowDraft.forms.map((form) =>
      form.formId === this.selectedFormId ? { ...form, components: activeComponents } : form
    );
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
    this.saveDraft();
  }

  updateWorkflowJson() {
    try {
      const parsed = JSON.parse(this.workflowJsonText);
      this.workflowDraft = {
        workflowId: parsed.workflowId || this.workflowDraft.workflowId || this.createWorkflowId(),
        status: parsed.status || "draft",
        theme: parsed.theme || this.selectedTheme,
        layout: parsed.layout || "form-page",
        components: Array.isArray(parsed.components) ? parsed.components : this.getActiveComponents(),
        command: parsed.command || this.commandText,
        date: parsed.date || this.workflowDraft.date,
        forms: Array.isArray(parsed.forms) ? parsed.forms : this.workflowDraft.forms,
        selectedFormId: parsed.selectedFormId || this.workflowDraft.selectedFormId || this.selectedFormId,
        redirects: parsed.redirects || this.workflowDraft.redirects || { success: "success", failure: "failed", admin: "dashboard" },
      };
      this.selectedFormId = this.workflowDraft.selectedFormId || this.selectedFormId;
      this.workflowDraft.components = this.getActiveComponents();
      this.commandText = this.workflowDraft.command || this.commandText;
      this.selectedTheme = this.workflowDraft.theme || this.selectedTheme;
      this.syncPreview();
      this.saveDraft();
    } catch {
      this.errorMessage = "Workflow JSON is invalid.";
    }
  }

  setWorkflowView(view: "designer" | "json") {
    this.workflowView = view;
  }

  setWorkflowControlsView(view: "components" | "layout" | "properties") {
    this.workflowControlsView = view;
  }

  onLayoutChange() {
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.syncPreview();
    this.saveDraft();
  }

  private extractTitle(command: string): string {
    const cleaned = command.trim();
    const markdownHeaderMatch = cleaned.match(/^#\s+(.+)$/m);
    if (markdownHeaderMatch && markdownHeaderMatch[1]) {
      return this.capitalizeWords(markdownHeaderMatch[1].trim());
    }

    if (/\b(?:registration|register)\b/i.test(cleaned)) {
      return "Registration";
    }

    const match = cleaned.match(/(?:create|build|generate|make)\s+(?:an?|the)?\s*(.+?)(?:\s+for\b|\s+with\b|\s+about\b|\s+using\b|\s+that\b|\s+to\b|\s+on\b|\s+by\b|$)/i);
    if (match && match[1]) {
      const title = match[1].replace(/\b(form|page|workflow|dashboard|gallery)\b/gi, "").trim();
      return title ? this.capitalizeWords(title) : "New Workflow";
    }

    return this.capitalizeWords(cleaned.replace(/^(?:create|build|generate|make)\s+/i, "").trim()) || "New Workflow";
  }

  private extractDescription(command: string): string {
    const cleaned = command.trim();
    const markdownDescriptionMatch = cleaned.match(/^#\s+.*?\n+([\s\S]+)$/m);
    if (markdownDescriptionMatch && markdownDescriptionMatch[1]) {
      const descriptionText = markdownDescriptionMatch[1].split(/\n\s*\n/)[0].trim();
      return this.capitalizeSentences(descriptionText);
    }

    const registrationMatch = cleaned.match(/registration(?:\s+for)?\s*(.*)$/i);
    if (registrationMatch && registrationMatch[1]) {
      return this.capitalizeSentences(registrationMatch[1].trim());
    }

    const formMatch = cleaned.match(/(?:create|build|generate|make).+?\b(?:registration|form|workflow)\b(?:\s+for)?\s*(.*)$/i);
    if (formMatch && formMatch[1]) {
      return this.capitalizeSentences(formMatch[1].trim());
    }

    return this.capitalizeSentences(cleaned.replace(/^(?:i\s+want\s+to\s+)?(?:create|build|generate|make)\s+(?:an?|the)?\s*/i, "").trim());
  }

  private extractDate(command: string): string {
    const datePatterns = [
      /\b(?:on\s+)?(\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\b(?:\s+\d{4})?)/i,
      /\b(?:on\s+)?((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+\d{4})?)/i,
      /\b(\d{4}-\d{2}-\d{2})\b/,
      /\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/,
      /\b(today|tomorrow|next\s+\w+|this\s+week|this\s+month)\b/i,
    ];

    for (const pattern of datePatterns) {
      const match = command.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    return "";
  }

  private capitalizeWords(value: string): string {
    return value
      .split(/\s+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(" ");
  }

  private capitalizeSentences(value: string): string {
    return value
      .replace(/(^|[\.\!\?]\s+)([a-z])/g, (_, prefix, letter) => prefix + letter.toUpperCase())
      .replace(/^\s+|\s+$/g, "");
  }

  getCanvasLayoutClass(): string {
    switch (this.workflowDraft.layout) {
      case "two-column":
        return "grid grid-cols-1 md:grid-cols-2 gap-3";
      case "three-column":
        return "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3";
      case "gallery":
        return "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3";
      case "dashboard":
        return "grid grid-cols-1 xl:grid-cols-2 gap-3";
      default:
        return "space-y-3";
    }
  }

  getWorkflowTree(): string {
    const treeLines: string[] = [];
    const indent = (level: number) => "  ".repeat(level);

    treeLines.push(`workflowId: ${this.workflowDraft.workflowId}`);
    treeLines.push(`status: ${this.workflowDraft.status}`);
    treeLines.push(`theme: ${this.workflowDraft.theme}`);
    treeLines.push(`layout: ${this.workflowDraft.layout}`);
    treeLines.push(`command: ${this.workflowDraft.command || "(none)"}`);
    treeLines.push(`components:`);

    this.workflowDraft.components.forEach((component, index) => {
      treeLines.push(`${indent(1)}[${index + 1}] ${component.type}`);
      if (component.label) {
        treeLines.push(`${indent(2)}label: ${component.label}`);
      }
      if (component.name) {
        treeLines.push(`${indent(2)}name: ${component.name}`);
      }
      if (component.placeholder) {
        treeLines.push(`${indent(2)}placeholder: ${component.placeholder}`);
      }
      if (component.sortOrder !== undefined) {
        treeLines.push(`${indent(2)}sortOrder: ${component.sortOrder}`);
      }
      if (component.options) {
        treeLines.push(`${indent(2)}options: ${component.options.join(", ")}`);
      }
    });

    return treeLines.join("\n");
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
      await firstValueFrom(this.submissionService.submit(this.workflowDraft.workflowId || this.draftId || "demo-workflow", data));
      localStorage.setItem(
        "lastSubmission",
        JSON.stringify({
          data,
          timestamp: new Date().toISOString(),
          success: true,
        })
      );
      const successFormId = this.workflowDraft.redirects?.success || "success";
      this.setSelectedForm(successFormId);
      this.setMode("preview");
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
      const failureFormId = this.workflowDraft.redirects?.failure || "failed";
      this.setSelectedForm(failureFormId);
      this.setMode("preview");
    } finally {
      this.isLoading = false;
    }
  }

  private syncPreview() {
    this.previewContent = this.sanitizer.bypassSecurityTrustHtml(this.generatePreviewHtml(this.workflowDraft));
    this.workflowJsonText = JSON.stringify(this.workflowDraft, null, 2);
    this.errorMessage = "";
  }

  private getDropIndex(event: DragEvent): number {
    const zone = (event.currentTarget as HTMLElement | null)?.closest("[data-drop-zone]") as HTMLElement | null;
    if (!zone) {
      return this.workflowDraft.components.length;
    }

    const rect = zone.getBoundingClientRect();
    const relativeY = event.clientY - rect.top;
    const items = Array.from(zone.querySelectorAll<HTMLElement>("[data-component-item]"));

    if (items.length === 0) {
      return this.workflowDraft.components.length;
    }

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const itemRect = item.getBoundingClientRect();
      const itemTop = itemRect.top - rect.top;
      const itemHeight = itemRect.height;
      if (relativeY < itemTop + itemHeight / 2) {
        return index;
      }
    }

    return items.length;
  }

  private reindexComponents() {
    this.workflowDraft.components.forEach((component, index) => {
      component.sortOrder = index + 1;
    });
  }

  private createEmptyWorkflow(): WorkflowDraft {
    const forms = this.buildDefaultForms(this.commandText);
    const activeForm = forms.find((form) => form.formId === "registration") || forms[0];
    if (activeForm.components.length > 0 && activeForm.components[0].type === "title") {
      activeForm.components[0].label = this.extractTitle(this.commandText) || "Registration";
    }
    if (activeForm.components.length > 1 && activeForm.components[1].type === "description") {
      activeForm.components[1].label = this.extractDescription(this.commandText) || "Complete the registration details.";
    }
    return {
      workflowId: this.createWorkflowId(),
      status: "draft",
      theme: this.selectedTheme,
      layout: "form-page",
      components: activeForm.components,
      command: this.commandText,
      date: this.commandText ? this.extractDate(this.commandText) : "",
      forms,
      selectedFormId: "registration",
      redirects: { success: "success", failure: "failed", admin: "dashboard" },
    };
  }

  private createWorkflowId(): string {
    return `wf-${Date.now()}`;
  }

  private removeRootMetadata(workflow: any): WorkflowDraft {
    const clean = { ...workflow };
    delete clean.title;
    delete clean.description;
    if (Array.isArray(clean.forms)) {
      clean.forms = clean.forms.map((form: any) => ({
        ...form,
        components: Array.isArray(form.components) ? form.components : [],
      }));
    }
    return clean;
  }

  private buildDefaultForms(command: string): WorkflowForm[] {
    const titleText = this.extractTitle(command) || "Registration";
    const descriptionText = this.extractDescription(command) || "Complete the registration details.";
    return [
      {
        formId: "registration",
        title: titleText,
        description: descriptionText,
        date: this.extractDate(command) || "",
        type: "registration",
        visible: true,
        components: [
          this.createComponent("title", titleText),
          this.createComponent("description", descriptionText),
          this.createComponent("input", "Full Name", "fullName", "Enter your full name", true),
          this.createComponent("input", "Age", "age", "Enter your age", true),
          this.createComponent("image", "Gcash Receipt", "receipt"),
          this.createComponent("input", "Transaction ID", "transactionId", "Enter transaction reference", true),
          this.createComponent("button", "Submit", "submit"),
        ],
      },
      {
        formId: "success",
        title: "Success Page",
        description: "Your registration was completed successfully.",
        date: "",
        type: "success",
        visible: true,
        components: [
          this.createComponent("icon", "🎉", undefined, undefined, false),
          this.createComponent("title", "Submission successful"),
          this.createComponent("description", "Your form was submitted and saved successfully."),
          this.createComponent("button", "Create another draft", "newDraft")
        ],
      },
      {
        formId: "failed",
        title: "Failed Page",
        description: "Submission failed. Please try again.",
        date: "",
        type: "failure",
        visible: true,
        components: [
          this.createComponent("icon", "⚠️", undefined, undefined, false),
          this.createComponent("title", "Submission failed"),
          this.createComponent("description", "There was an issue processing your submission."),
          this.createComponent("button", "Try again", "retry")
        ],
      },
      {
        formId: "dashboard",
        title: "Creator Dashboard",
        description: "Admin view of registration metrics.",
        date: "",
        type: "dashboard",
        visible: false,
        components: [this.createComponent("text", "Dashboard: Total entries and performance metrics." )],
      },
    ];
  }

  private buildWorkflowFromCommand(command: string, theme: string, workflowId: string): WorkflowDraft {
    const titleText = this.extractTitle(command) || "Registration";
    const descriptionText = this.extractDescription(command) || "Complete the registration details.";
    const forms = this.buildDefaultForms(command);
    const activeForm = forms.find((form) => form.formId === "registration") || forms[0];

    if (activeForm.components.length > 0 && activeForm.components[0].type === "title") {
      activeForm.components[0].label = titleText;
    }
    if (activeForm.components.length > 1 && activeForm.components[1].type === "description") {
      activeForm.components[1].label = descriptionText;
    }

    const workflow: WorkflowDraft = {
      workflowId: workflowId || this.createWorkflowId(),
      status: "draft",
      theme,
      layout: /gallery/i.test(command)
        ? "gallery"
        : /dashboard/i.test(command)
        ? "dashboard"
        : /form|register|submit/i.test(command)
        ? "form-page"
        : "form-page",
      components: activeForm.components,
      command,
      date: this.extractDate(command),
      forms,
      selectedFormId: "registration",
      redirects: { success: "success", failure: "failed", admin: "dashboard" },
    };

    const hasComponent = (matcher: (item: WorkflowComponent) => boolean) => workflow.components.some(matcher);

    if (/name/i.test(command) && !hasComponent((item) => item.name === "fullName" || /full name/i.test(item.label || ""))) {
      workflow.components.push(this.createComponent("input", "Full Name", "fullName", "Enter your full name", true));
    }
    if (/age/i.test(command) && !hasComponent((item) => item.name === "age" || /age/i.test(item.label || ""))) {
      workflow.components.push(this.createComponent("input", "Age", "age", "Enter your age", true));
    }
    if (/email/i.test(command) && !hasComponent((item) => item.name === "email" || /email/i.test(item.label || ""))) {
      workflow.components.push(this.createComponent("input", "Email", "email", "Enter your email", true));
    }
    if (/payment|gcash|receipt|image/i.test(command) && !hasComponent((item) => item.type === "image" || /receipt|payment/i.test(item.label || ""))) {
      workflow.components.push(this.createComponent("image", "Payment Receipt", "receipt"));
      if (!hasComponent((item) => item.name === "refNumber" || /transaction/i.test(item.label || ""))) {
        workflow.components.push(this.createComponent("input", "Transaction Reference Number", "refNumber", "GCash reference number", true));
      }
    }
    if (/message|comment|note/i.test(command) && !hasComponent((item) => item.name === "message" || /message|comment|note/i.test(item.label || ""))) {
      workflow.components.push(this.createComponent("textarea", "Message", "message", "Describe your request", true));
    }
    if (workflow.components.length === 0) {
      workflow.components.push(this.createComponent("text", "Welcome", "welcome"));
    }
    if ((/submit|register|form/i.test(command) || hasComponent((item) => item.type === "input" || item.type === "image")) && !hasComponent((item) => item.type === "button")) {
      workflow.components.push(this.createComponent("button", "Submit", "submit"));
    }

    this.reindexComponentsForList(workflow.components);
    workflow.forms = workflow.forms.map((form) =>
      form.formId === workflow.selectedFormId
        ? { ...form, components: workflow.components }
        : form
    );
    return workflow;
  }

  private reindexComponentsForList(components: WorkflowComponent[]) {
    components.forEach((component, index) => {
      component.sortOrder = index + 1;
    });
  }

  private createComponent(type: string, label?: string, name?: string, placeholder?: string, required = false): WorkflowComponent {
    const defaultLabel =
      type === "title"
        ? "Page Title"
        : type === "description"
        ? "Page description goes here."
        : type === "label"
        ? "Label Text"
        : type === "span"
        ? "Span text"
        : label;
    const component: WorkflowComponent = {
      id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      label: defaultLabel,
      name,
      placeholder,
      required,
      sortOrder: 0,
    };

    if (type === "card") {
      component.image = "https://placehold.co/300x200";
      component.price = "₱0";
      component.button = "Add";
    }

    if (type === "grid") {
      component.columns = 3;
      component.items = [
        { image: "https://placehold.co/300x200", title: "Product A", price: "₱100", button: "Add to Cart" },
        { image: "https://placehold.co/300x200", title: "Product B", price: "₱200", button: "Add to Cart" },
      ];
    }
    if (type === "dropdown") {
      component.options = ["Option 1", "Option 2"];
    }

    return component;
  }

  private generatePreviewHtml(workflow: WorkflowDraft): string {
    const activeForm = workflow.forms?.find((form) => form.formId === workflow.selectedFormId) || workflow.forms?.[0];
    const themeClasses = workflow.theme === "corporate"
      ? { shell: "bg-slate-50", title: "text-slate-800", field: "border border-slate-300 rounded px-3 py-2 w-full", button: "bg-blue-600 text-white rounded px-4 py-2" }
      : { shell: "bg-white", title: "text-gray-900", field: "border border-gray-300 rounded-md px-3 py-2 w-full", button: "bg-black text-white rounded-md px-4 py-2" };
    const pageClasses = activeForm?.type === "success"
      ? "bg-emerald-50 border border-emerald-200"
      : activeForm?.type === "failure"
      ? "bg-red-50 border border-red-200"
      : "bg-white border border-gray-200";

    const componentFields = workflow.components.map((component) => {
      switch (component.type) {
        case "title":
          return `<div class="rounded-3xl bg-white p-6 shadow-sm"><h1 class="text-3xl font-bold text-slate-900">${component.label || "Title"}</h1></div>`;
        case "description":
          return `<div class="rounded-3xl bg-white p-5 shadow-sm"><p class="text-sm text-slate-600">${component.label || "Description"}</p></div>`;
        case "span":
          return `<div class="rounded-2xl bg-white p-3 shadow-sm"><span class="text-sm text-slate-500">${component.label || "Span"}</span></div>`;
        case "text":
          return `<div class="rounded-3xl bg-white p-5 shadow-sm"><p class="text-sm text-gray-600">${component.label || "Text block"}</p></div>`;
        case "icon":
          return `<div class="rounded-full bg-white p-6 shadow-sm text-center"><div class="text-6xl">${component.label || "🎉"}</div><p class="mt-3 text-sm text-gray-600">${component.content || "Icon or emoji"}</p></div>`;
        case "card":
          return `
            <div class="rounded-lg bg-white p-4 shadow-sm">
              <img src="${component.image || 'https://placehold.co/600x400'}" alt="${component.label || ''}" class="w-full h-40 object-cover rounded-md mb-3" />
              <div class="flex items-center justify-between">
                <div>
                  <h3 class="font-semibold text-slate-900">${component.label || 'Product'}</h3>
                  <div class="text-sm text-slate-600">${component.price || ''}</div>
                </div>
                <button class="bg-blue-600 text-white rounded px-3 py-1">${component.button || 'Add'}</button>
              </div>
            </div>`;
        case "image":
          return `
            <div class="rounded-3xl bg-white p-4 shadow-sm">
              <label class="block text-sm font-medium mb-2">${component.label || "Upload Image"}</label>
              <input type="file" name="${component.name || "image"}" accept="image/*" class="block w-full text-sm text-gray-600" />
            </div>`;
        case "grid":
          const cols = component.columns || 3;
          const gridClass = `grid grid-cols-1 sm:grid-cols-${cols} gap-4`;
          const items = (component.items || []) as any[];
          const cards = items
            .map(
              (it) => `
                <div class="rounded-lg bg-white p-4 shadow-sm">
                  <img src="${it.image || 'https://placehold.co/600x400'}" alt="${it.title || ''}" class="w-full h-36 object-cover rounded-md mb-3" />
                  <div class="flex items-center justify-between">
                    <div>
                      <h4 class="font-semibold text-slate-900">${it.title || ''}</h4>
                      <div class="text-sm text-slate-600">${it.price || ''}</div>
                    </div>
                    <button class="bg-blue-600 text-white rounded px-3 py-1">${it.button || 'Add to Cart'}</button>
                  </div>
                </div>`
            )
            .join('');
          return `<div class="${gridClass}">${cards}</div>`;
        case "list":
          const listItems = component.items || component.options || [];
          return `<ul class="list-disc pl-5 space-y-1">${(listItems as any[]).map((li) => `<li>${li.title || li || ''}</li>`).join('')}</ul>`;
        case "date-picker":
          return `
            <div class="rounded-3xl bg-white p-4 shadow-sm">
              <label class="block text-sm font-medium mb-2">${component.label || 'Date'}</label>
              <input type="date" name="${component.name || 'date'}" class="${themeClasses.field}" />
            </div>`;
        case "textarea":
          return `
            <div class="rounded-3xl bg-white p-4 shadow-sm">
              <label class="block text-sm font-medium mb-2">${component.label || "Message"}</label>
              <textarea name="${component.name || "message"}" placeholder="${component.placeholder || ""}" class="${themeClasses.field}" rows="4"></textarea>
            </div>`;
        case "dropdown":
          return `
            <div class="rounded-3xl bg-white p-4 shadow-sm">
              <label class="block text-sm font-medium mb-2">${component.label || "Choose"}</label>
              <select name="${component.name || "dropdown"}" class="${themeClasses.field}">
                ${(component.options || ["Option 1", "Option 2"]).map((option) => `<option value="${option}">${option}</option>`).join("")}
              </select>
            </div>`;
        case "button":
          const buttonType = component.name === "submit" ? "submit" : "button";
          return `<div class="rounded-3xl bg-white p-4 shadow-sm"><button type="${buttonType}" class="${themeClasses.button} font-medium w-full">${component.label || "Submit"}</button></div>`;
        case "label":
          return `<div class="rounded-2xl bg-white p-3 shadow-sm" style="${component.fontColor ? `color:${component.fontColor};` : ""}${component.fontSize ? `font-size:${component.fontSize};` : ""}"><span class="text-sm text-slate-700">${component.label || "Label"}</span></div>`;
        case "checkbox":
          return `<div class="rounded-3xl bg-white p-4 shadow-sm"><label class="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" name="${component.name || "checkbox"}" /> ${component.label || "Agree"}</label></div>`;
        case "radio":
          return `<div class="rounded-3xl bg-white p-4 shadow-sm"><label class="flex items-center gap-2 text-sm text-gray-700"><input type="radio" name="${component.name || "radio"}" /> ${component.label || "Option"}</label></div>`;
        default:
          return `
            <div class="rounded-3xl bg-white p-4 shadow-sm">
              <label class="block text-sm font-medium mb-2">${component.label || "Field"}</label>
              <input type="text" name="${component.name || "field"}" placeholder="${component.placeholder || ""}" class="${themeClasses.field}" ${component.required ? "required" : ""} />
            </div>`;
      }
    }).join("");

    const workflowIdField = `<input type="hidden" name="workflowId" value="${workflow.workflowId}" />`;

    const layoutContent = (() => {
      if (workflow.components.length === 0) {
        return `<div class="rounded-2xl bg-white p-6 text-sm text-gray-500 shadow-sm">Add components in the builder to create your workflow.</div>`;
      }

      switch (workflow.layout) {
        case "two-column":
          return `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">${componentFields}</div>`;
        case "three-column":
          return `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">${componentFields}</div>`;
        case "gallery":
          return `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">${componentFields}</div>`;
        case "dashboard":
          return `<div class="grid grid-cols-1 xl:grid-cols-2 gap-4">${componentFields}</div>`;
        default:
          return `<div class="space-y-4">${componentFields}</div>`;
      }
    })();

    return `
      <div class="${themeClasses.shell} p-8 rounded-lg max-w-3xl mx-auto ${pageClasses} shadow-sm">
        <form class="space-y-6">
          ${workflowIdField}
          ${layoutContent}
        </form>
      </div>`;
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
