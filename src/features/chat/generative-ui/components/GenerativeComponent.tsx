import { useRef, useState, type ChangeEvent } from 'react';
import { CalendarDays, Check, Copy, ExternalLink, FileText, MapPin, Star, ThumbsDown, ThumbsUp, Upload } from 'lucide-react';
import { format, isMatch, parse } from 'date-fns';
import { AreaChart, Area, BarChart, Bar, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MarkdownMessage } from '../../components/MarkdownMessage';
import type { RendererContext, UiNode, UiValue } from '../types';
import styles from '../styles/generative-ui.module.scss';

type Option = { label: string; value: string; description?: string; imageUrl?: string; disabled?: boolean };
const asString = (v: unknown, fallback = '') => typeof v === 'string' ? v : fallback;
const asNumber = (v: unknown, fallback = 0) => typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const options = (v: unknown): Option[] => Array.isArray(v) ? v.flatMap((x) => typeof x === 'object' && x !== null && typeof (x as Record<string, unknown>).label === 'string' && typeof (x as Record<string, unknown>).value === 'string' ? [x as Option] : []) : [];
const records = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : [];
function safeUrl(value: unknown) { const s = asString(value); try { const url = new URL(s, window.location.origin); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } }
function emit(node: UiNode, ctx: RendererContext, eventType: Parameters<RendererContext['onInteraction']>[0]['eventType'], value: UiValue) { void Promise.resolve(ctx.onInteraction({ messageId: ctx.messageId, componentId: node.id, componentType: node.type, eventType, value, surfaceId: asString(node.props.__a2uiSurfaceId) || undefined, actionName: asString(node.props.__a2uiActionName) || undefined, userMessage: asString(node.props.__a2uiUserMessage) || undefined, actionContext: typeof node.props.__a2uiActionContext === 'object' ? node.props.__a2uiActionContext as Record<string, unknown> : undefined, submittedAt: eventType === 'submit' || eventType === 'confirm' ? new Date().toISOString() : undefined })).catch(() => undefined); }
function Title({ node }: { node: UiNode }) { const title = asString(node.props.title || node.props.label); const description = asString(node.props.description || node.props.helperText); return title || description ? <div className={styles.heading}>{title && <strong>{title}{node.props.required ? <span aria-label="Bắt buộc"> *</span> : null}</strong>}{description && <span>{description}</span>}</div> : null; }
function Action({ node, ctx, label, value = null }: { node: UiNode; ctx: RendererContext; label?: string; value?: UiValue }) { const submitted = Object.hasOwn(ctx.submitted, node.id); return <button type="button" className={styles.primaryButton} disabled={submitted || Boolean(node.props.disabled)} onClick={() => emit(node, ctx, node.type === 'confirmation' ? 'confirm' : 'submit', value ?? ctx.values[node.id] ?? null)}>{submitted ? <><Check size={15} /> Đã gửi</> : label || asString(node.props.submitLabel || node.props.label, 'Xác nhận')}</button>; }
function Field({ node, ctx, inputType = 'text' }: { node: UiNode; ctx: RendererContext; inputType?: string }) {
  const isDate = inputType === 'date';
  const displayDate = (date: string) => date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');
  const [value, setValue] = useState(() => { const initial = asString(ctx.values[node.id] ?? node.props.defaultValue); return isDate ? displayDate(initial) : initial; });
  const calendar = useRef<HTMLInputElement>(null);
  const isoDate = (date: string) => date.length === 10 && isMatch(date, 'dd/MM/yyyy') ? format(parse(date, 'dd/MM/yyyy', new Date()), 'yyyy-MM-dd') : '';
  const dateError = isDate && value && !isoDate(value) ? 'Nhập ngày hợp lệ theo ngày/tháng/năm.' : '';
  const max = asNumber(node.props.maxLength, 0); const error = ctx.fieldErrors?.[asString(node.props.__a2uiFieldKey)] || dateError || (node.props.required && !value ? 'Trường này là bắt buộc.' : '');
  const change = (next: string) => {
    if (isDate) {
      const deleting = next.length < value.length;
      next = displayDate(next).replace(/\D/g, '').slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2');
      if (!deleting && (next.length === 2 || next.length === 5)) next += '/';
    }
    setValue(next); emit(node, ctx, 'change', isDate ? isoDate(next) : next);
  };
  const control = inputType === 'textarea' ? <textarea aria-label={asString(node.props.label)} required={Boolean(node.props.required)} className={styles.control} rows={asNumber(node.props.rows, 3)} maxLength={max || undefined} placeholder={asString(node.props.placeholder)} value={value} aria-invalid={Boolean(error)} onChange={(e) => change(e.target.value)} /> : <input
    ref={(input) => { input?.setCustomValidity(dateError); }} aria-label={asString(node.props.label)} required={Boolean(node.props.required)} className={styles.control}
    type={isDate ? 'text' : inputType} inputMode={isDate ? 'numeric' : undefined} maxLength={isDate ? 10 : undefined}
    style={isDate ? { boxSizing: 'border-box', paddingRight: 40 } : undefined}
    min={node.props.min as number | undefined} max={node.props.max as number | undefined} step={node.props.step as number | undefined}
    placeholder={isDate ? 'dd/mm/yyyy' : asString(node.props.placeholder)} value={value} aria-invalid={Boolean(error)} onChange={(e) => change(e.target.value)} />;
  return <div className={styles.field}><Title node={node}/>{isDate ? <div style={{ position: 'relative' }}>
    {control}<button type="button" aria-label={`Chọn ${asString(node.props.label, 'ngày').toLowerCase()} bằng lịch`}
      style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 0, background: 'transparent', cursor: 'pointer' }}
      onClick={() => calendar.current?.showPicker?.()}><CalendarDays size={18}/></button>
    <input ref={calendar} type="date" hidden value={isoDate(value)} min={asString(node.props.min) || undefined} max={asString(node.props.max) || undefined} onChange={(e) => change(e.target.value)}/>
  </div> : control}{max ? <span className={styles.help}>{value.length}/{max}</span> : null}{error && <span className={styles.error}>{error}</span>}{node.props.submitLabel ? <Action node={node} ctx={ctx} value={isDate ? isoDate(value) : value} /> : null}</div>;
}
function Choices({ node, ctx, multiple = false, appearance = 'list' }: { node: UiNode; ctx: RendererContext; multiple?: boolean; appearance?: 'list' | 'chips' | 'cards' }) {
  const opts = options(node.props.options); const initial = ctx.values[node.id] ?? (multiple ? [] : ''); const [selected, setSelected] = useState<UiValue>(initial);
  const update = (v: string) => { const next = multiple ? ((Array.isArray(selected) ? selected : []).includes(v) ? (selected as string[]).filter((i) => i !== v) : [...(Array.isArray(selected) ? selected : []), v]) : v; setSelected(next); emit(node, ctx, multiple ? 'change' : 'select', next); };
  if (node.type === 'dropdown' || node.type === 'multi_select') return <div className={styles.field}><Title node={node}/><select className={styles.control} multiple={multiple} value={Array.isArray(selected) ? selected : selected as string} onChange={(e) => { const next = multiple ? [...e.currentTarget.selectedOptions].map((o) => o.value) : e.currentTarget.value; setSelected(next); emit(node, ctx, multiple ? 'change' : 'select', next); }}>{!multiple && <option value="">{asString(node.props.placeholder, 'Chọn một phương án')}</option>}{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>{Boolean(node.props.submitLabel) && <Action node={node} ctx={ctx} value={selected}/>}</div>;
  return <div className={styles.field}><Title node={node}/><div className={appearance === 'chips' ? styles.chips : appearance === 'cards' ? styles.cardOptions : styles.optionList}>{opts.map((o) => { const active = multiple ? Array.isArray(selected) && selected.includes(o.value) : selected === o.value; return <button type="button" key={o.value} disabled={o.disabled} className={`${styles.option} ${active ? styles.selected : ''}`} aria-pressed={active} onClick={() => update(o.value)}>{o.imageUrl && safeUrl(o.imageUrl) ? <img src={safeUrl(o.imageUrl)} alt=""/> : null}<span><b>{o.label}</b>{o.description && <small>{o.description}</small>}</span></button>; })}</div>{Boolean(node.props.submitLabel) && <Action node={node} ctx={ctx} value={selected}/>}</div>;
}
function Chart({ node }: { node: UiNode }) { const data = records(node.props.data); const x = asString(node.props.xKey, 'name'); const y = asString(node.props.yKey, 'value'); const colors = ['#d71113','#263a8b','#ee8b27','#24a568','#805ad5']; const kind = node.type; return <div className={styles.chart}><Title node={node}/><ResponsiveContainer width="100%" height={240}>{kind === 'pie_chart' || kind === 'donut_chart' ? <PieChart><Pie data={data} dataKey={y} nameKey={x} innerRadius={kind === 'donut_chart' ? 58 : 0} outerRadius={86}>{data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]}/>)}</Pie><Tooltip/></PieChart> : kind === 'line_chart' ? <LineChart data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey={x}/><YAxis/><Tooltip/><Line type="monotone" dataKey={y} stroke={colors[0]} strokeWidth={2}/></LineChart> : kind === 'area_chart' ? <AreaChart data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey={x}/><YAxis/><Tooltip/><Area type="monotone" dataKey={y} stroke={colors[0]} fill="#f8d7d7"/></AreaChart> : <BarChart data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey={x}/><YAxis/><Tooltip/><Bar dataKey={y} fill={colors[0]} radius={[5,5,0,0]}/></BarChart>}</ResponsiveContainer></div>; }
function DataTable({ node }: { node: UiNode }) { const columns = records(node.props.columns); const rows = records(node.props.rows); return <div className={styles.tableWrap}>{(node.props.title || node.props.label) ? <Title node={node}/> : null}<table><thead><tr>{columns.map((c, i) => <th key={asString(c.key, String(i))}>{asString(c.label, asString(c.key))}</th>)}</tr></thead><tbody>{rows.map((row, ri) => <tr key={ri}>{columns.map((col, ci) => <td key={ci}>{String(row[asString(col.key)] ?? '—')}</td>)}</tr>)}</tbody></table>{!rows.length && <p className={styles.empty}>Chưa có dữ liệu.</p>}</div>; }
export function GenerativeComponent({ node, context: ctx }: { node: UiNode; context: RendererContext }) {
  const p = node.props; const children = node.children?.map((child) => ctx.renderNode(child, 1));
  if (['text_input','number_input','phone_input','email_input','date_picker','time_picker','search_input'].includes(node.type)) return <Field node={node} ctx={ctx} inputType={node.type === 'number_input' ? 'number' : node.type === 'email_input' ? 'email' : node.type === 'date_picker' ? 'date' : node.type === 'time_picker' ? 'time' : node.type === 'phone_input' ? 'tel' : 'text'}/>;
  if (node.type === 'textarea') return <Field node={node} ctx={ctx} inputType="textarea"/>;
  if (node.type === 'date_range_picker') return <div className={styles.field}><Title node={node}/><div className={styles.range}><Field node={{...node,id:`${node.id}-start`,props:{...p,label:'Từ ngày'}}} ctx={ctx} inputType="date"/><Field node={{...node,id:`${node.id}-end`,props:{...p,label:'Đến ngày'}}} ctx={ctx} inputType="date"/></div></div>;
  if (node.type === 'file_upload' || node.type === 'image_upload') return <UploadField node={node} ctx={ctx}/>;
  if (['radio_group','segmented_control'].includes(node.type)) return <Choices node={node} ctx={ctx} appearance={node.type === 'segmented_control' ? 'chips' : 'list'}/>;
  if (['checkbox_group','multi_select'].includes(node.type)) return <Choices node={node} ctx={ctx} multiple appearance="list"/>;
  if (node.type === 'dropdown') return <Choices node={node} ctx={ctx}/>;
  if (node.type === 'selectable_card_group') return <Choices node={node} ctx={ctx} multiple={Boolean(p.multiple)} appearance="cards"/>;
  if (node.type === 'quick_replies') return <Choices node={node} ctx={ctx} appearance="chips"/>;
  if (node.type === 'toggle_switch') return <Toggle node={node} ctx={ctx}/>;
  if (node.type === 'slider' || node.type === 'range_slider') return <Slider node={node} ctx={ctx}/>;
  if (node.type === 'rating') return <Rating node={node} ctx={ctx}/>;
  if (node.type === 'action_button') return <Action node={node} ctx={ctx}/>;
  if (node.type === 'button_group') return <div className={styles.actions}>{options(p.actions || p.options).map((o) => <button type="button" key={o.value} className={styles.secondaryButton} onClick={() => emit(node,ctx,'click',o.value)}>{o.label}</button>)}</div>;
  if (node.type === 'confirmation') return <div className={styles.callout}><Title node={node}/><div className={styles.actions}><Action node={node} ctx={ctx} label={asString(p.confirmLabel,'Xác nhận')} value={true}/><button type="button" className={styles.secondaryButton} onClick={() => emit(node,ctx,'cancel',false)}>{asString(p.cancelLabel,'Hủy')}</button></div></div>;
  if (node.type === 'feedback') return <div className={styles.actions}><button aria-label="Hữu ích" className={styles.iconButton} onClick={() => emit(node,ctx,'feedback','positive')}><ThumbsUp size={17}/></button><button aria-label="Chưa hữu ích" className={styles.iconButton} onClick={() => emit(node,ctx,'feedback','negative')}><ThumbsDown size={17}/></button></div>;
  if (node.type === 'link_button') { const url=safeUrl(p.url); return url ? <a className={styles.primaryButton} href={url} target="_blank" rel="noreferrer">{asString(p.label,'Mở liên kết')}<ExternalLink size={15}/></a> : <div className={styles.fallback}>Đường dẫn không hợp lệ.</div>; }
  if (node.type === 'cta_card' || node.type === 'info_card' || node.type === 'link_preview' || node.type === 'file_card') return <article className={styles.infoCard}>{safeUrl(p.imageUrl || p.thumbnailUrl) ? <img src={safeUrl(p.imageUrl || p.thumbnailUrl)} alt=""/> : null}<div><Title node={node}/>{p.metadata ? <span className={styles.help}>{asString(p.metadata)}</span>:null}{node.type === 'file_card' && <FileText size={18}/>} {node.type === 'cta_card' && <Action node={node} ctx={ctx}/>}</div></article>;
  if (node.type === 'card_list' || node.type === 'card_grid' || node.type === 'carousel') return <div className={node.type === 'card_grid' ? styles.cardGrid : styles.cardRail}>{options(p.items || p.options).map((o) => <article className={styles.infoCard} key={o.value}>{o.imageUrl && <img src={safeUrl(o.imageUrl)} alt=""/>}<div><b>{o.label}</b><p>{o.description}</p></div></article>)}</div>;
  if (node.type === 'accordion') return <div className={styles.accordion}>{records(p.items).map((item,i) => <details key={i}><summary>{asString(item.title)}</summary><p>{asString(item.content)}</p></details>)}</div>;
  if (node.type === 'tabs') return <Tabs node={node} ctx={ctx}/>;
  if (node.type === 'badge') return <span className={styles.badge}>{asString(p.label || p.text)}</span>;
  if (node.type === 'alert') return <div className={`${styles.alert} ${styles[asString(p.tone,'info')] || ''}`} role="alert"><b>{asString(p.title)}</b><span>{asString(p.description || p.message)}</span></div>;
  if (node.type === 'key_value_list') return <dl className={styles.keyValues}>{records(p.items).map((i,n) => <div key={n}><dt>{asString(i.key || i.label)}</dt><dd>{asString(i.value)}</dd></div>)}</dl>;
  if (node.type === 'stat_card') return <div className={styles.stat}><span>{asString(p.label || p.title)}</span><b>{asString(p.value)}{asString(p.unit)}</b><small>{asString(p.trend)}</small></div>;
  if (node.type === 'comparison_table' || node.type === 'data_table') return <DataTable node={node}/>;
  if (node.type === 'timeline' || node.type === 'schedule_list') return <>{(p.title || p.label) ? <Title node={node}/> : null}<ol className={styles.timeline}>{records(p.items || p.events).map((i,n) => { const timeRange = [asString(i.startTime), asString(i.endTime)].filter(Boolean).join(' - '); const meta = [asString(i.day), asString(i.date || i.time), timeRange].filter(Boolean).join(' · '); const detail = [asString(i.location), asString(i.description)].filter(Boolean).join(' — '); return <li key={n}><b>{asString(i.title || i.label)}</b>{meta ? <span>{meta}</span> : null}{detail ? <p>{detail}</p> : null}</li>; })}</ol></>;
  if (node.type === 'stepper' || node.type === 'progress_bar') { const value=asNumber(p.value || p.current,0); return <div className={styles.progress}><Title node={node}/><div><i style={{width:`${Math.min(100,Math.max(0,value))}%`}}/></div><span>{value}%</span></div>; }
  if (['bar_chart','line_chart','pie_chart','donut_chart','area_chart'].includes(node.type)) return <Chart node={node}/>;
  if (node.type === 'calendar') return <div className={styles.calendar}><Title node={node}/>{records(p.events).map((e,i) => <div key={i}><b>{asString(e.date)}</b> {asString(e.title)}</div>)}</div>;
  if (node.type === 'map') return <div className={styles.map}><MapPin size={22}/><span>{asString(p.fallbackText,'Bản đồ sẽ hiển thị khi Map adapter được cấu hình.')}</span></div>;
  if (node.type === 'image') { const url=safeUrl(p.src || p.url); return url ? <img className={styles.media} src={url} alt={asString(p.alt)} /> : <div className={styles.fallback}>Ảnh không hợp lệ.</div>; }
  if (node.type === 'image_gallery') return <div className={styles.gallery}>{(Array.isArray(p.images)?p.images:[]).map((src,i) => safeUrl(src) ? <img key={i} src={safeUrl(src)} alt=""/> : null)}</div>;
  if (node.type === 'video' || node.type === 'audio') { const url=safeUrl(p.src || p.url); return url ? node.type === 'video' ? <video className={styles.media} controls src={url}/> : <audio controls src={url}/> : <div className={styles.fallback}>Nguồn media không hợp lệ.</div>; }
  if (node.type === 'markdown') return <MarkdownMessage>{asString(p.content)}</MarkdownMessage>;
  if (node.type === 'code_block') return <CodeBlock code={asString(p.code || p.content)} language={asString(p.language)}/>;
  if (node.type === 'divider') return <hr className={styles.divider}/>;
  if (node.type === 'grid') return <div className={styles.grid}>{children}</div>;
  if (node.type === 'form' || node.type === 'multi_step_form') return <BoundForm node={node} ctx={ctx}/>;
  if (node.type === 'section' || node.type === 'stack' || node.type === 'form_field') return <section className={styles.section}><Title node={node}/>{children}</section>;
  return <div className={styles.fallback}>Component “{node.type}” đang được chuẩn bị.</div>;
}
function BoundForm({ node, ctx }: { node: UiNode; ctx: RendererContext }) {
  const [error, setError] = useState('');
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const payload: Record<string, unknown> = {};
  let missing = false;
  const collect = (fields: UiNode[]) => fields.forEach((field) => {
    const key = asString(field.props.__a2uiFieldKey);
    if (key) {
      const raw = ctx.values[field.id] ?? field.props.defaultValue ?? '';
      const value = field.type === 'number_input' && raw !== '' ? Number(raw) : raw;
      payload[key] = value === '' && !field.props.required ? null : value;
      if (field.props.required && (value === '' || value === null)) missing = true;
    }
    collect(field.children ?? []);
  });
  collect(node.children ?? []);
  return <section className={styles.section}>
    <Title node={node}/><fieldset ref={fieldsRef} disabled={Boolean(ctx.submitted[node.id])} style={{ border: 0, padding: 0, margin: 0 }}>{node.children?.map((child) => <div key={child.id}>{ctx.renderNode(child, 1)}</div>)}</fieldset>
    {error && <span role="alert" className={styles.error}>{error}</span>}
    <button type="button" className={styles.primaryButton} disabled={Object.hasOwn(ctx.submitted, node.id)} onClick={() => {
      if (missing) { setError('Vui lòng điền các trường bắt buộc.'); return; }
      const fields = fieldsRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
      if (fields && [...fields].some((field) => !field.reportValidity())) return;
      setError(''); emit(node, ctx, 'submit', payload);
    }}>{asString(node.props.submitLabel, 'Gửi')}</button>
  </section>;
}
function Toggle({node,ctx}:{node:UiNode;ctx:RendererContext}) { const [on,setOn]=useState(Boolean(node.props.defaultValue)); return <div className={styles.field}><Title node={node}/><button className={`${styles.toggle} ${on?styles.on:''}`} role="switch" aria-checked={on} onClick={()=>{setOn(!on);emit(node,ctx,'change',!on)}}><i/></button></div> }
function Slider({node,ctx}:{node:UiNode;ctx:RendererContext}) { const [value,setValue]=useState(asNumber(node.props.defaultValue,asNumber(node.props.min))); return <div className={styles.field}><Title node={node}/><input type="range" min={asNumber(node.props.min)} max={asNumber(node.props.max,100)} step={asNumber(node.props.step,1)} value={value} onChange={(e)=>{const n=Number(e.target.value);setValue(n);emit(node,ctx,'change',n)}}/><span className={styles.help}>{value}{asString(node.props.unit)}</span></div> }
function Rating({node,ctx}:{node:UiNode;ctx:RendererContext}) { const [value,setValue]=useState(0); return <div className={styles.field}><Title node={node}/><div className={styles.rating}>{Array.from({length:asNumber(node.props.max,5)},(_,i)=><button key={i} aria-label={`${i+1} sao`} onClick={()=>{setValue(i+1);emit(node,ctx,'select',i+1)}}><Star fill={i<value?'currentColor':'none'}/></button>)}</div></div> }
function UploadField({node,ctx}:{node:UiNode;ctx:RendererContext}) { const [file,setFile]=useState<File|null>(null); const onChange=(e:ChangeEvent<HTMLInputElement>)=>{const f=e.target.files?.[0]||null;setFile(f);if(f)emit(node,ctx,'upload',{name:f.name,size:f.size,type:f.type})}; return <div className={styles.field}><Title node={node}/><label className={styles.upload}><Upload size={18}/><span>{file?`${file.name} (${Math.ceil(file.size/1024)} KB)`:asString(node.props.label,'Chọn tệp')}</span><input type="file" accept={node.type==='image_upload'?'image/*':asString(node.props.accept)} onChange={onChange}/></label></div> }
function Tabs({node,ctx}:{node:UiNode;ctx:RendererContext}) { const items=records(node.props.items); const [active,setActive]=useState(0); return <div className={styles.tabs}><div role="tablist">{items.map((i,n)=><button role="tab" aria-selected={active===n} key={n} onClick={()=>{setActive(n);emit(node,ctx,'select',asString(i.value,String(n)))}}>{asString(i.label||i.title)}</button>)}</div><div role="tabpanel">{asString(items[active]?.content)}</div></div> }
function CodeBlock({code,language}:{code:string;language:string}) { const [copied,setCopied]=useState(false); const copy=async()=>{await navigator.clipboard?.writeText(code);setCopied(true);window.setTimeout(()=>setCopied(false),1200)}; return <pre className={styles.code}><header><span>{language||'text'}</span><button onClick={()=>void copy()}><Copy size={14}/>{copied?'Đã chép':'Sao chép'}</button></header><code>{code}</code></pre> }
