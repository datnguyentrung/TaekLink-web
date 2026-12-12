"""Verify field-only changes, preserving titles to expose mapping omissions."""
import json
import os
import time
import uuid
from pathlib import Path
import requests
from dotenv import dotenv_values
from neo4j import GraphDatabase

s = requests.Session()
s.trust_env = False
base = 'http://127.0.0.1:8080/api/v1'
auth = s.post(base + '/auth/mobile/login', json={'phoneNumber': os.environ['E2E_PHONE'], 'password': os.environ['E2E_PASSWORD'], 'idDevice': 'codex-knowledge-e2e', 'platform': 'WEB'}, timeout=20).json()
tenant = auth['activeTenant']['tenantId']
s.headers.update({'Authorization': 'Bearer ' + auth['accessToken'], 'X-Tenant-Id': tenant})
env = dotenv_values('D:/TKD_Van_Quan/ai-receptionist-be-py/.env')
driver = GraphDatabase.driver(env['NEO4J_URI'], auth=(env['NEO4J_USERNAME'], env['NEO4J_PASSWORD']))
run = 'E2E-FIELD-' + uuid.uuid4().hex[:8]
results = []

def facts(item):
    with driver.session(database=env.get('NEO4J_DATABASE') or 'neo4j') as db:
        return db.run('MATCH (v:TaekwondoSourceVersion {tenantId:$t,versionId:$i}) OPTIONAL MATCH (v)-[:ASSERTS_FACT]->(f) RETURN collect(f.statement) AS facts', t=tenant, i=item).single()['facts']

def wait(item):
    deadline = time.monotonic() + 45
    while True:
        r = s.get(base + '/knowledge/items/' + item, timeout=20)
        data = r.json()
        if data.get('status') != 'PROCESSING' or time.monotonic() >= deadline:
            return data
        time.sleep(2)

cases = [
    ('belt-rank', {'name': run + ' Dai vang', 'rank_order': 2, 'color': 'Vang', 'exam_requirements': ['Thuc hien ky thuat da tong truoc Taekwondo'], 'required_concepts': [], 'required_poomsae': []}, {'exam_requirements': ['Thuc hien bai quyen Taegeuk Il Jang va ky thuat da vong cau']}),
    ('discount-rule', {'name': run + ' Uu dai', 'discount_type': 'PERCENTAGE', 'discount_value': 10, 'min_months': 6, 'min_students': 1, 'priority': 10, 'stackable': False, 'description': 'Uu dai hoc phi Taekwondo cho hoc vien dang ky dai han', 'applicable_plan_ids': [], 'branch_ids': []}, {'discount_value': 15}),
]
try:
    for form, payload, changes in cases:
        entry = {'form': form, 'changes': changes}
        results.append(entry)
        item = None
        try:
            payload['tenant_id'] = tenant
            r = s.post(base + '/knowledge/forms/' + form, json=payload, timeout=30)
            entry['create_http'] = r.status_code
            data = r.json()
            item = data.get('item_id')
            if not item:
                entry['error'] = data
                continue
            data = wait(item)
            entry['create_status'] = data.get('status')
            entry['validators'] = data.get('validator_outcomes')
            entry['facts_before'] = facts(item)
            updated = {**data['structured_payload'], **changes}
            updated.pop('_graph_sync', None)
            r = s.put(base + '/knowledge/items/' + item + '/form', json=updated, timeout=30)
            entry['update_http'] = r.status_code
            data = wait(item)
            entry['update_status'] = data.get('status')
            entry['changes_saved'] = all(data.get('structured_payload', {}).get(k) == v for k,v in changes.items())
            entry['facts_after'] = facts(item)
            entry['graph_changed'] = entry['facts_before'] != entry['facts_after']
        finally:
            if item:
                r = s.delete(base + '/knowledge/items/' + item, timeout=30)
                entry['delete_http'] = r.status_code
                entry['remaining_facts'] = facts(item)
            print(json.dumps(entry, ensure_ascii=True), flush=True)
finally:
    driver.close()
    Path('artifacts/knowledge-field-report.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
