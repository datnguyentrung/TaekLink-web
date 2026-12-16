from pathlib import Path
import hashlib,json,re,sys
base=Path(__file__).resolve().parents[1]
root=base.parents[1]
inventoryName='IMPLEMENTATION-SOURCE-INVENTORY.json' if '--implementation' in sys.argv else 'SOURCE-INVENTORY.json'
inventory=json.loads((base/'research'/inventoryName).read_text(encoding='utf-8'))
drift=[f['path'] for f in inventory['files'] if hashlib.sha256((root/f['path']).read_bytes()).hexdigest()!=f['sha256']]
missing=[]
for p in base.rglob('*.md'):
 for raw in re.findall(r'\]\(([^\n]+?)\)',p.read_text(encoding='utf-8')):
  target=raw.strip('<>').split('#')[0]
  if not target or target.startswith(('http:','https:','mailto:')):continue
  target=re.sub(r':\d+$','',target)
  dest=Path(target) if re.match(r'^[A-Za-z]:',target) else p.parent/target
  if not dest.exists():missing.append({'doc':str(p.relative_to(root)),'target':raw})
result={'sourceFilesChecked':len(inventory['files']),'sourceDrift':drift,'missingLinks':missing}
(base/'research'/('IMPLEMENTATION-DOCUMENT-CHECKS.json' if '--implementation' in sys.argv else 'DOCUMENT-CHECKS.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(result,ensure_ascii=False,indent=2))
raise SystemExit(bool(drift or missing))
