import type { ComponentType, RendererContext, UiNode } from './types';
import { GenerativeComponent } from './components/GenerativeComponent';

export type RegisteredComponent = (node: UiNode, context: RendererContext) => React.ReactNode;
export const componentRegistry: Record<ComponentType, RegisteredComponent> = Object.fromEntries(
  (Object.keys({
    text_input: 1, textarea: 1, number_input: 1, phone_input: 1, email_input: 1, date_picker: 1, time_picker: 1, date_range_picker: 1, file_upload: 1, image_upload: 1,
    radio_group: 1, checkbox_group: 1, dropdown: 1, multi_select: 1, segmented_control: 1, toggle_switch: 1, slider: 1, range_slider: 1, selectable_card_group: 1, rating: 1,
    quick_replies: 1, action_button: 1, button_group: 1, cta_card: 1, link_button: 1, confirmation: 1, feedback: 1, form: 1, multi_step_form: 1, search_input: 1,
    info_card: 1, card_list: 1, card_grid: 1, carousel: 1, accordion: 1, tabs: 1, badge: 1, alert: 1, key_value_list: 1, stat_card: 1, comparison_table: 1, timeline: 1, stepper: 1, progress_bar: 1,
    data_table: 1, bar_chart: 1, line_chart: 1, pie_chart: 1, donut_chart: 1, area_chart: 1, calendar: 1, schedule_list: 1, map: 1, image: 1, image_gallery: 1, video: 1, audio: 1, file_card: 1, link_preview: 1,
    section: 1, stack: 1, grid: 1, divider: 1, markdown: 1, code_block: 1, form_field: 1,
  }) as ComponentType[]).map((type) => [type, (node: UiNode, context: RendererContext) => <GenerativeComponent key={node.id} node={node} context={context} />]),
) as Record<ComponentType, RegisteredComponent>;
