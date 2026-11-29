import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { DynamicUiRenderer } from '@/features/chat/generative-ui/renderer/DynamicUiRenderer';
import { COMPONENT_GROUPS, type InteractionEvent, type UiMessage, type UiNode } from '@/features/chat/generative-ui/types';
import { playgroundMessage, samplesByType } from '@/features/chat/generative-ui/mocks/playground.mock';
import styles from './generative-ui-playground.module.scss';

const fallback = (type: string): UiNode => ({ id: `preview-${type}`, type: type as UiNode['type'], props: { title: type, description: 'Cấu hình mẫu tối thiểu.' } });
export default function GenerativeUiPlaygroundPage() {
  const [query, setQuery] = useState(''); const [selected, setSelected] = useState('checkbox_group'); const [json, setJson] = useState(JSON.stringify({ ...playgroundMessage, content: [samplesByType.checkbox_group] }, null, 2)); const [events, setEvents] = useState<InteractionEvent[]>([]); const [mobile, setMobile] = useState(false);
  const parsed = useMemo(() => { try { return JSON.parse(json) as UiMessage; } catch { return null; } }, [json]);
  const select = (type: string) => { const node = samplesByType[type] ?? fallback(type); setSelected(type); setJson(JSON.stringify({ messageId: 'playground-preview', role: 'assistant', schemaVersion: '1.0', content: [node] }, null, 2)); setEvents([]); };
  const copy = async () => { await navigator.clipboard.writeText(json); toast.success('Đã sao chép JSON mẫu.'); };
  return <main className={styles.page}><header><div><h1>Generative UI Playground</h1><p>Preview dùng cùng Dynamic UI Renderer với chat. Chỉ dành cho developer/admin.</p></div><button onClick={() => setMobile(!mobile)}>{mobile ? 'Chế độ desktop' : 'Chế độ mobile'}</button></header><div className={styles.layout}><aside><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm component" aria-label="Tìm component"/>{Object.entries(COMPONENT_GROUPS).map(([group, types]) => { const shown=types.filter((type)=>type.includes(query.toLowerCase())); return shown.length ? <section key={group}><h2>{group}</h2>{shown.map(type=><button className={selected===type?styles.active:''} key={type} onClick={()=>select(type)}>{type}</button>)}</section> : null; })}</aside><section className={styles.workspace}><div className={styles.previewTitle}><h2>Preview</h2><span>{parsed ? selected : 'JSON không hợp lệ'}</span></div><div className={`${styles.preview} ${mobile?styles.mobile:''}`}>{parsed ? <DynamicUiRenderer message={parsed} onInteraction={(event)=>setEvents((old)=>[event,...old].slice(0,8))}/> : <p>JSON phải là một UI Message hợp lệ.</p>}</div><div className={styles.editorHeader}><h2>JSON schema mẫu</h2><button onClick={()=>void copy()}><Copy size={15}/> Sao chép</button></div><textarea value={json} onChange={(e)=>setJson(e.target.value)} spellCheck={false}/></section><aside className={styles.events}><h2>Interaction events</h2>{events.length ? events.map((event,i)=><pre key={i}>{JSON.stringify(event,null,2)}</pre>) : <p>Tương tác với preview để xem event.</p>}</aside></div></main>;
}
