/**
 * component-renderer.ts
 * ---------------------------------------------------------------------------
 * Converts a single validated Component (from schema.ts) into an Angular
 * template HTML fragment. Each renderer is a pure function of the
 * component's own fields — no knowledge of siblings or layout.
 *
 * Data binding convention used throughout the generated templates:
 *  - Form-ish inputs bind to `formData.<safeKey>` via [(ngModel)].
 *  - The host component (template-generator.ts) declares `formData: any = {}`
 *    and a `submitted` flag used by the notification/success message.
 *  - Buttons of type "button" with a submit-page ancestor rely on the
 *    surrounding <form> element to fire (ngSubmit); a lone submit button
 *    outside a form just calls onSubmit() directly via (click).
 * ---------------------------------------------------------------------------
 */

import { Component, ComponentType } from "../schema";

// Basic HTML-escaping so labels/placeholders from the AI can't break the
// generated template or inject markup.
function esc(value: string | undefined): string {
  if (!value) return "";
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Turns a human label into a safe object-key-ish binding name,
// e.g. "Email Address" -> "emailAddress"
function toBindingKey(label: string | undefined, fallback: string): string {
  const source = label && label.trim().length > 0 ? label : fallback;
  const camel = source
    .trim()
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(/\s+/)
    .map((word, i) =>
      i === 0 ? word.charAt(0).toLowerCase() + word.slice(1) : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join("");
  return camel.length > 0 ? camel : fallback;
}

type Renderer = (c: Component, index: number) => string;

const renderChildren = (children: Component[] | undefined): string =>
  (children ?? []).map((child, i) => renderComponent(child, i)).join("\n  ");

const RENDERERS: Record<ComponentType, Renderer> = {
  text: (c) => `<p class="${esc(c.class)}">${esc(c.label) || ""}</p>`,

  button: (c) =>
    `<button type="submit" class="${esc(c.class)}">${esc(c.label) || "Submit"}</button>`,

  input: (c, i) => {
    const key = toBindingKey(c.label, `input${i}`);
    return `<div class="flex flex-col gap-1">
  ${c.label ? `<label class="text-sm font-medium">${esc(c.label)}</label>` : ""}
  <input type="${c.inputType ?? "text"}" [(ngModel)]="formData.${key}" name="${key}"
    placeholder="${esc(c.placeholder)}" ${c.required ? "required" : ""} class="${esc(c.class)}" />
</div>`;
  },

  dropdown: (c, i) => {
    const key = toBindingKey(c.label, `dropdown${i}`);
    const options = (c.options ?? [])
      .map((opt) => `<option value="${esc(opt)}">${esc(opt)}</option>`)
      .join("\n    ");
    return `<div class="flex flex-col gap-1">
  ${c.label ? `<label class="text-sm font-medium">${esc(c.label)}</label>` : ""}
  <select [(ngModel)]="formData.${key}" name="${key}" class="${esc(c.class)}">
    ${options}
  </select>
</div>`;
  },

  list: (c) => {
    const items = (c.options ?? []).map((opt) => `<li>${esc(opt)}</li>`).join("\n  ");
    return `<ul class="${esc(c.class)}">\n  ${items}\n</ul>`;
  },

  checkbox: (c, i) => {
    const key = toBindingKey(c.label, `checkbox${i}`);
    return `<label class="flex items-center gap-2 ${esc(c.class)}">
  <input type="checkbox" [(ngModel)]="formData.${key}" name="${key}" />
  ${esc(c.label) || ""}
</label>`;
  },

  radio: (c, i) => {
    const key = toBindingKey(c.label, `radio${i}`);
    const options = (c.options ?? [])
      .map(
        (opt) => `<label class="flex items-center gap-2">
    <input type="radio" name="${key}" value="${esc(opt)}" [(ngModel)]="formData.${key}" />
    ${esc(opt)}
  </label>`
      )
      .join("\n  ");
    return `<div class="flex flex-col gap-1 ${esc(c.class)}">\n  ${options}\n</div>`;
  },

  textarea: (c, i) => {
    const key = toBindingKey(c.label, `textarea${i}`);
    return `<div class="flex flex-col gap-1">
  ${c.label ? `<label class="text-sm font-medium">${esc(c.label)}</label>` : ""}
  <textarea [(ngModel)]="formData.${key}" name="${key}" placeholder="${esc(c.placeholder)}"
    class="${esc(c.class)}"></textarea>
</div>`;
  },

  "date-picker": (c, i) => {
    const key = toBindingKey(c.label, `date${i}`);
    return `<div class="flex flex-col gap-1">
  ${c.label ? `<label class="text-sm font-medium">${esc(c.label)}</label>` : ""}
  <input type="date" [(ngModel)]="formData.${key}" name="${key}" class="${esc(c.class)}" />
</div>`;
  },

  "time-picker": (c, i) => {
    const key = toBindingKey(c.label, `time${i}`);
    return `<div class="flex flex-col gap-1">
  ${c.label ? `<label class="text-sm font-medium">${esc(c.label)}</label>` : ""}
  <input type="time" [(ngModel)]="formData.${key}" name="${key}" class="${esc(c.class)}" />
</div>`;
  },

  clock: (c) => `<app-live-clock class="${esc(c.class)}"></app-live-clock>`,

  table: (c) => {
    const headers = c.options ?? [];
    const headerRow = headers.map((h) => `<th class="text-left px-3 py-2">${esc(h)}</th>`).join("\n      ");
    return `<table class="${esc(c.class)} w-full border-collapse">
  <thead>
    <tr>
      ${headerRow}
    </tr>
  </thead>
  <tbody>
    <!-- rows populated by the host component's data source -->
  </tbody>
</table>`;
  },

  image: (c) =>
    `<img src="${esc(c.src) || "https://placehold.co/600x400"}" alt="${esc(c.label)}" class="${esc(c.class)}" />`,

  video: (c) =>
    `<video src="${esc(c.src)}" controls class="${esc(c.class)}"></video>`,

  link: (c) => `<a href="${esc(c.href) || "#"}" class="${esc(c.class)}">${esc(c.label) || "Link"}</a>`,

  card: (c) => `<div class="${esc(c.class)}">
  ${c.label ? `<h3 class="font-semibold mb-2">${esc(c.label)}</h3>` : ""}
  ${renderChildren(c.children)}
</div>`,

  panel: (c) => `<section class="${esc(c.class)}">
  ${c.label ? `<h3 class="font-semibold mb-2">${esc(c.label)}</h3>` : ""}
  ${renderChildren(c.children)}
</section>`,

  navigation: (c) => {
    const items = c.options ?? [];
    const links = items.map((item) => `<a href="#" class="hover:underline">${esc(item)}</a>`).join("\n    ");
    return `<nav class="${esc(c.class)} flex gap-4 items-center">\n    ${links}\n  </nav>`;
  },

  notification: (c) => `<div *ngIf="submitted" class="${esc(c.class)}">
  ${esc(c.label) || "Success! Your submission was received."}
</div>`,

  auth: (c) => `<app-auth-widget class="${esc(c.class)}"></app-auth-widget>`,
};

export function renderComponent(component: Component, index: number): string {
  const renderer = RENDERERS[component.type];
  if (!renderer) {
    throw new Error(`No renderer registered for component type "${component.type}"`);
  }
  return renderer(component, index);
}
