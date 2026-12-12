import type { ReactNode } from 'react';

export const COMPONENT_TYPES = [
  'text_input', 'textarea', 'number_input', 'phone_input', 'email_input', 'date_picker', 'time_picker', 'date_range_picker', 'file_upload', 'image_upload',
  'radio_group', 'checkbox_group', 'dropdown', 'multi_select', 'segmented_control', 'toggle_switch', 'slider', 'range_slider', 'selectable_card_group', 'rating',
  'quick_replies', 'action_button', 'button_group', 'cta_card', 'link_button', 'confirmation', 'feedback',
  'form', 'multi_step_form', 'search_input',
  'info_card', 'card_list', 'card_grid', 'carousel', 'accordion', 'tabs', 'badge', 'alert', 'key_value_list', 'stat_card', 'comparison_table', 'timeline', 'stepper', 'progress_bar',
  'data_table', 'bar_chart', 'line_chart', 'pie_chart', 'donut_chart', 'area_chart', 'calendar', 'schedule_list', 'map',
  'image', 'image_gallery', 'video', 'audio', 'file_card', 'link_preview',
  'section', 'stack', 'grid', 'divider', 'markdown', 'code_block', 'form_field',
] as const;

export type ComponentType = (typeof COMPONENT_TYPES)[number];
export type UiValue = string | number | boolean | string[] | { min: number; max: number } | Record<string, unknown> | null;
export type UiProps = Record<string, unknown>;

export type UiNode = { id: string; type: ComponentType; props: UiProps; children?: UiNode[] };
export type UiMessage = { messageId: string; role: 'assistant' | 'user' | 'system'; schemaVersion: '1.0'; content: UiNode[] };
export type InteractionEventType = 'change' | 'select' | 'submit' | 'click' | 'confirm' | 'cancel' | 'upload' | 'feedback';
export type InteractionEvent = { eventId?: string; messageId: string; componentId: string; componentType: ComponentType; eventType: InteractionEventType; value: UiValue; surfaceId?: string; actionName?: string; userMessage?: string; actionContext?: Record<string, unknown>; submittedAt?: string };
export type RendererContext = { messageId: string; values: Record<string, UiValue>; submitted: Record<string, UiValue>; fieldErrors?: Record<string, string>; onInteraction: (event: InteractionEvent) => Promise<void | { completed: boolean }> | void; renderNode: (node: UiNode, depth?: number) => ReactNode };

export const COMPONENT_GROUPS: Record<string, ComponentType[]> = {
  'Nhập liệu': ['text_input', 'textarea', 'number_input', 'phone_input', 'email_input', 'date_picker', 'time_picker', 'date_range_picker', 'file_upload', 'image_upload'],
  'Lựa chọn': ['radio_group', 'checkbox_group', 'dropdown', 'multi_select', 'segmented_control', 'toggle_switch', 'slider', 'range_slider', 'selectable_card_group', 'rating'],
  'Hành động & biểu mẫu': ['quick_replies', 'action_button', 'button_group', 'cta_card', 'link_button', 'confirmation', 'feedback', 'form', 'multi_step_form', 'search_input'],
  'Thông tin': ['info_card', 'card_list', 'card_grid', 'carousel', 'accordion', 'tabs', 'badge', 'alert', 'key_value_list', 'stat_card', 'comparison_table', 'timeline', 'stepper', 'progress_bar'],
  'Dữ liệu & media': ['data_table', 'bar_chart', 'line_chart', 'pie_chart', 'donut_chart', 'area_chart', 'calendar', 'schedule_list', 'map', 'image', 'image_gallery', 'video', 'audio', 'file_card', 'link_preview'],
  'Bố cục': ['section', 'stack', 'grid', 'divider', 'markdown', 'code_block'],
};
