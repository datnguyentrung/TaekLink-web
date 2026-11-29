import type { UiMessage, UiNode } from '../types';

export const playgroundMessage: UiMessage = {
  messageId: 'playground-welcome', role: 'assistant', schemaVersion: '1.0', content: [
    { id: 'intro', type: 'markdown', props: { content: '### Generative UI\nĐây là phản hồi gồm Markdown, một lựa chọn và dữ liệu trực quan trong cùng một message.' } },
    { id: 'goals', type: 'checkbox_group', props: { title: 'Mục tiêu tập luyện', description: 'Chọn tất cả mục tiêu phù hợp.', submitLabel: 'Xác nhận lựa chọn', options: [{ label: 'Nâng cao sức khỏe', value: 'health' }, { label: 'Kỹ năng tự vệ', value: 'defense' }, { label: 'Tính kỷ luật', value: 'discipline' }] } },
    { id: 'attendance', type: 'bar_chart', props: { title: 'Buổi tập theo tuần', xKey: 'week', yKey: 'visits', data: [{ week: 'T1', visits: 12 }, { week: 'T2', visits: 18 }, { week: 'T3', visits: 15 }, { week: 'T4', visits: 22 }] } },
  ],
};

export const samplesByType: Record<string, UiNode> = {
  text_input: { id:'text', type:'text_input', props:{ label:'Họ và tên', placeholder:'Nhập tên của bạn', required:true, submitLabel:'Lưu' } },
  checkbox_group: playgroundMessage.content[1],
  quick_replies: { id:'quick', type:'quick_replies', props:{ title:'Bạn muốn tìm hiểu gì?', options:[{label:'Lịch học',value:'schedule'},{label:'Học phí',value:'tuition'},{label:'Học thử',value:'trial'}] } },
  info_card: { id:'info', type:'info_card', props:{ title:'Thông tin mới', description:'Một thẻ thông tin dùng lại được, không chứa quy tắc nghiệp vụ.' } },
  data_table: { id:'table', type:'data_table', props:{ columns:[{key:'name',label:'Hạng mục'},{key:'value',label:'Giá trị'}], rows:[{name:'Điểm danh',value:'92%'},{name:'Buổi học',value:'18'}] } },
  bar_chart: playgroundMessage.content[2],
  form: { id:'form', type:'form', props:{ title:'Biểu mẫu mẫu', submitLabel:'Gửi biểu mẫu' }, children:[{ id:'form-name',type:'text_input',props:{label:'Tên người liên hệ',required:true}},{id:'form-phone',type:'phone_input',props:{label:'Số điện thoại'}}] },
};
