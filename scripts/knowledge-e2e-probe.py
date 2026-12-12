"""Live API/Neo4j probe. Only deletes records created by this run."""
import json
import os
import time
import uuid
from pathlib import Path

import requests
from dotenv import dotenv_values
from neo4j import GraphDatabase

ROOT = Path(__file__).resolve().parents[1]
RUN = 'E2E-' + uuid.uuid4().hex[:10]
BASE = 'http://127.0.0.1:8080/api/v1'
s = requests.Session()
s.trust_env = False
report = {'run': RUN, 'baseline': {}, 'forms': [], 'cleanup': []}

def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)

def request(method, path, payload=None):
    r = s.request(method, BASE + path, json=payload, timeout=40)
    try:
        data = r.json()
    except ValueError:
        data = r.text[:1000]
    return r.status_code, data

code, auth = request('POST', '/auth/mobile/login', {
    'phoneNumber': os.environ['E2E_PHONE'], 'password': os.environ['E2E_PASSWORD'],
    'idDevice': 'codex-knowledge-e2e', 'platform': 'WEB',
})
assert code == 200, (code, auth)
tenant = auth['activeTenant']['tenantId']
s.headers.update({'Authorization': 'Bearer ' + auth['accessToken'], 'X-Tenant-Id': tenant})
report['tenant'] = tenant

env = dotenv_values('D:/TKD_Van_Quan/ai-receptionist-be-py/.env')
driver = GraphDatabase.driver(env['NEO4J_URI'], auth=(env['NEO4J_USERNAME'], env['NEO4J_PASSWORD']), connection_timeout=12)
database = env.get('NEO4J_DATABASE') or 'neo4j'

def graph(item):
    with driver.session(database=database) as db:
        rows = db.run('''MATCH (v:TaekwondoSourceVersion {tenantId:$tenant, versionId:$item})
            OPTIONAL MATCH (v)-[:HAS_CHUNK]->(c:TaekwondoChunk)
            OPTIONAL MATCH (v)-[:ASSERTS_FACT]->(f:TaekwondoKnowledgeFact)
            RETURN v.documentName AS title, collect(DISTINCT c.text) AS chunks,
            collect(DISTINCT f.statement) AS facts''', tenant=tenant, item=item).data()
        counts = db.run('''MATCH (n {tenantId:$tenant}) WHERE
            (n:TaekwondoSourceVersion AND n.versionId=$item) OR
            (n:TaekwondoChunk AND n.versionId=$item) OR
            (n:TaekwondoKnowledgeFact AND n.versionId=$item)
            RETURN count(n) AS count''', tenant=tenant, item=item).single()['count']
        return {'nodes': counts, 'data': rows}

def wait_item(item, seconds=45):
    until = time.monotonic() + seconds
    while True:
        code, data = request('GET', '/knowledge/items/' + item)
        if code != 200 or data.get('status') != 'PROCESSING' or time.monotonic() >= until:
            return code, data
        time.sleep(2)

text = RUN + ' kiem thu duong truyen Taekwondo'
forms = {
    'center-profile': {'title': RUN + ' Trung tam', 'history': text, 'branch_ids': []},
    'facility-item': {'name': RUN + ' Tham tap', 'category': 'MAT', 'description': text},
    'policy-rule': {'title': RUN + ' Hoc thu', 'category': 'TRIAL', 'summary': text, 'conditions': [], 'branch_ids': []},
    'class-suitability': {'profile_code': RUN + '-profile', 'min_age': 6, 'max_age': 10, 'target_goals': ['FITNESS'], 'curriculum_summary': text, 'curriculum_modules': [], 'training_plan_ids': []},
    'enrollment-step': {'title': RUN + ' Dang ky', 'step_order': 1, 'description': text, 'required_documents': [], 'channel': 'ONLINE', 'training_plan_ids': []},
    'taekwondo-concept': {'name': RUN + ' Ap Chagi', 'category': 'TECHNIQUE', 'target_audience': 'ALL', 'description': text},
    'poomsae': {'name': RUN + ' Taegeuk', 'movement_count': 18, 'description': text},
    'belt-rank': {'name': RUN + ' Dai trang', 'rank_order': 1, 'color': 'Trang', 'exam_requirements': [text], 'required_concepts': [], 'required_poomsae': []},
    'discount-rule': {'name': RUN + ' Uu dai', 'discount_type': 'PERCENTAGE', 'discount_value': 10, 'min_months': 6, 'min_students': 1, 'stackable': False, 'priority': 10, 'applicable_plan_ids': [], 'description': text, 'branch_ids': []},
}
created = []
try:
    driver.verify_connectivity()
    report['neo4j_connected'] = True
    code, items = request('GET', '/knowledge/items')
    report['baseline']['list'] = {'http': code, 'count': len(items) if isinstance(items, list) else None}
    for form in forms:
        code, data = request('GET', '/knowledge/forms/' + form + '/published')
        report['baseline'][form] = {'http': code, 'detail': data.get('detail') if isinstance(data, dict) else data}
    emit({'baseline': report['baseline']})
    for form, payload in forms.items():
        payload['tenant_id'] = tenant
        entry = {'form': form}
        report['forms'].append(entry)
        try:
            code, data = request('POST', '/knowledge/forms/' + form, payload)
            entry['create_http'] = code
            if code not in (200, 201, 202) or not isinstance(data, dict) or not data.get('item_id'):
                entry['create_error'] = data
                emit(entry)
                continue
            item = data['item_id']
            created.append(item)
            entry['item_id'] = item
            _, data = wait_item(item)
            entry['create_status'] = data.get('status')
            entry['create_error'] = {k: data.get(k) for k in ['last_error_code', 'last_error_message', 'rejected_facts', 'conflicts'] if data.get(k)}
            entry['create_graph'] = graph(item)
            updated = dict(data.get('structured_payload') or payload)
            updated.pop('_graph_sync', None)
            if form == 'class-suitability':
                updated['curriculum_summary'] = text + ' UPDATED'
                updated['max_age'] = 11
            else:
                key = 'title' if 'title' in updated else 'name'
                updated[key] += ' UPDATED'
                for key in ['history', 'summary', 'description']:
                    if key in updated:
                        updated[key] += ' UPDATED'
            code, result = request('PUT', '/knowledge/items/' + item + '/form', updated)
            entry['update_http'] = code
            if code == 200:
                _, result = wait_item(item)
                entry['update_status'] = result.get('status')
                entry['update_version'] = result.get('version')
                entry['payload_matches'] = all(result.get('structured_payload', {}).get(k) == v for k, v in updated.items())
                entry['update_error'] = {k: result.get(k) for k in ['last_error_code', 'last_error_message', 'rejected_facts', 'conflicts'] if result.get(k)}
                entry['update_graph'] = graph(item)
                entry['graph_changed'] = entry['create_graph'] != entry['update_graph']
            else:
                entry['update_error'] = result
            code, result = request('DELETE', '/knowledge/items/' + item)
            entry['delete_http'] = code
            entry['delete_response'] = result
            entry['after_delete_http'] = request('GET', '/knowledge/items/' + item)[0]
            entry['after_delete_graph'] = graph(item)
            if code in (200, 204) and entry['after_delete_graph']['nodes'] == 0:
                created.remove(item)
        except Exception as exc:
            entry['exception'] = type(exc).__name__ + ': ' + str(exc)
        emit(entry)
finally:
    for item in created:
        try:
            code, data = request('DELETE', '/knowledge/items/' + item)
            report['cleanup'].append({'item_id': item, 'http': code, 'graph': graph(item)})
        except Exception as exc:
            report['cleanup'].append({'item_id': item, 'error': str(exc)})
    driver.close()
    output = ROOT / 'artifacts' / 'knowledge-e2e-report.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    emit({'report': str(output), 'cleanup': report['cleanup']})
