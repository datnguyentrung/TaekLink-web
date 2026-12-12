"""Invoke the production chat router with real configured LLMs; observe, never mock.
Run from ai-receptionist-be-py. No action POST, credentials, form submission or Lead write.
This diagnostic harness mounts the existing router in-process to avoid unrelated app startup.
"""
import asyncio
import hashlib
import importlib.util
import json
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

WEB = Path(__file__).resolve().parents[3]
BACKEND = WEB.parent / "ai-receptionist-be-py"
sys.path.insert(0, str(BACKEND))
import httpx
from fastapi import FastAPI
from app.core.config import settings
from app.agent.adk.model_factory import TimedGemini
from app.agent.routing.hybrid_root_agent import HybridRootAgent
import app.agent.routing.hybrid_root_agent as root_module
import app.generative_ui.compiler as compiler
import app.generative_ui.service as service_module
from app.generative_ui.catalog import load_catalog
from app.generative_ui.validator import validate_a2ui_messages
from app.generative_ui.data_tools import CapturedDataTool
from google.genai.models import AsyncModels

OUTPUT = Path(__file__).parent
attempt = sys.argv[1] if len(sys.argv) > 1 else "01"
file = OUTPUT / f"LIVE_A2UI_ATTEMPT_{attempt}.actual.json"
trace = {"startedUtc": datetime.now(UTC).isoformat(), "kind": "REAL_LLM_EXISTING_BACKEND_API_ATTEMPT",
    "transport": "HTTP POST via httpx.ASGITransport, existing app/api/agent_api.py router; no dependency overrides",
    "noFormSubmit": True, "noBrowser": True,
    "clefCalls": [], "routing": [], "agents": [], "modelRequests": [], "providerCalls": [], "tools": [], "compilations": []}
models = {}

def clean_error(exc):
    value = str(exc)
    for secret in [settings.GEMINI_API_KEY, settings.CLOUDFLARE_AUTH_TOKEN, settings.CLOUDFLARE_ACCOUNT_ID]:
        if secret:
            value = value.replace(secret, "[REDACTED]")
    return {"type": type(exc).__name__, "message": value[:3000]}

def save():
    file.write_text(json.dumps(trace, ensure_ascii=False, indent=2, default=str), encoding="utf-8")

def instruction_text(value):
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "\n".join(instruction_text(part) for part in value)
    if getattr(value, "parts", None):
        return "\n".join(part.text for part in value.parts if part.text)
    return "" if value is None else str(value)

original_infer = root_module.infer_scores

def observe_clef(message, history):
    call = {"input": message, "startedUtc": datetime.now(UTC).isoformat()}
    trace["clefCalls"].append(call)
    try:
        result = original_infer(message, history)
        call["result"] = result.model_dump()
        return result
    except Exception as exc:
        call["error"] = clean_error(exc)
        raise
    finally:
        save()
root_module.infer_scores = observe_clef
original_route = HybridRootAgent._route_request
async def observe_route(self, message, history):
    result, rejected = await original_route(self, message, history)
    trace["routing"].append({"result": result.model_dump(), "rejected": rejected})
    save()
    return result, rejected
HybridRootAgent._route_request = observe_route
original_resolve = HybridRootAgent._resolve_task_scoped_agent

def observe_resolve(self, name, task_scores=None):
    agent = original_resolve(self, name, task_scores)
    if agent is not None:
        models[id(getattr(agent, "model", None))] = name
        trace["agents"].append({"name": name, "taskScores": task_scores,
            "tools": [getattr(tool, "name", getattr(tool, "__name__", "")) for tool in getattr(agent, "tools", [])]})
    save()
    return agent
HybridRootAgent._resolve_task_scoped_agent = observe_resolve
original_model = TimedGemini.generate_content_async
async def observe_model(self, llm_request, stream=False):
    prompt = instruction_text(llm_request.config.system_instruction)
    record = {"agent": models.get(id(self), "unknown"), "model": self.model,
        "systemInstruction": prompt, "systemInstructionSha256": hashlib.sha256(prompt.encode()).hexdigest(), "responses": []}
    trace["modelRequests"].append(record)
    save()
    try:
        async for response in original_model(self, llm_request, stream=stream):
            content = response.content
            record["responses"].append({"rawVisibleText": "".join(part.text for part in (getattr(content, "parts", None) or []) if part.text and not getattr(part, "thought", False)),
                "functionCalls": [part.function_call.model_dump(mode="json", exclude_none=True) for part in (getattr(content, "parts", None) or []) if part.function_call],
                "usage": response.usage_metadata.model_dump(mode="json", exclude_none=True) if response.usage_metadata else None})
            save()
            yield response
    except Exception as exc:
        record["error"] = clean_error(exc)
        save()
        raise
TimedGemini.generate_content_async = observe_model
original_provider = AsyncModels.generate_content
async def observe_provider(self, *, model, contents, config=None):
    call = {"model": model, "startedUtc": datetime.now(UTC).isoformat()}
    trace["providerCalls"].append(call)
    save()
    start = time.perf_counter()
    try:
        result = await original_provider(self, model=model, contents=contents, config=config)
        call["usage"] = result.usage_metadata.model_dump(mode="json", exclude_none=True) if result.usage_metadata else None
        call["success"] = True
        return result
    except Exception as exc:
        call["error"] = clean_error(exc)
        raise
    finally:
        call["elapsedMs"] = round((time.perf_counter() - start) * 1000)
        save()
AsyncModels.generate_content = observe_provider
original_tool = CapturedDataTool.run_async
async def observe_tool(self, *, args, tool_context):
    item = {"name": self.name, "args": args}
    trace["tools"].append(item)
    # An explicit safety guard aborts writes rather than substituting a tool result.
    # It does not select the agent, shape its prompt, or generate any UI.
    if self.name == "register_lead":
        item["blocked"] = "Diagnostic run is not authorized to create a Lead"
        save()
        raise RuntimeError(item["blocked"])
    try:
        result = await original_tool(self, args=args, tool_context=tool_context)
        item["result"] = result
        save()
        return result
    except Exception as exc:
        item["error"] = clean_error(exc)
        save()
        raise
CapturedDataTool.run_async = observe_tool
original_compile = compiler.compile_response

def observe_compile(raw, **kwargs):
    blocks, fallback = original_compile(raw, **kwargs)
    trace["compilations"].append({"rawInput": raw, "scope": kwargs, "blocks": blocks, "fallbackUsed": fallback})
    save()
    return blocks, fallback
compiler.compile_response = observe_compile
service_module.compile_response = observe_compile

async def main():
    spec = importlib.util.spec_from_file_location("live_backend_agent_api", BACKEND / "app/api/agent_api.py")
    api = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = api
    spec.loader.exec_module(api)
    app = FastAPI()
    app.include_router(api.router)
    catalog_id = load_catalog().catalog_id
    session_id = "live-a2ui-review-" + uuid4().hex
    body = {"message": "Tôi muốn đăng ký học thử Taekwondo cho con, cho tôi điền thông tin đăng ký nhé.",
        "sessionId": session_id, "capabilities": {"supportsA2ui": True,
        "supportedProtocolVersions": ["1.0"], "supportedCatalogIds": [catalog_id]}}
    # Synthetic guest identity only: rendering a form is allowed; no access token is used.
    headers = {"X-Tenant-Id": "a2ui-review-no-write", "X-User-Id": "guest-a2ui-review"}
    trace["request"] = {"method": "POST", "path": "/api/v1/agent/chat", "headers": headers, "body": body}
    save()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://backend.local", timeout=180) as client:
        response = await client.post("/api/v1/agent/chat", json=body, headers=headers)
    trace["httpStatus"] = response.status_code
    trace["finalResponse"] = response.json()
    surfaces = [message["createSurface"] for block in trace["finalResponse"].get("content", []) if block["type"] == "a2ui" for message in block["messages"] if "createSurface" in message]
    checks = []
    for surface in surfaces:
        validate_a2ui_messages([{"version": "1.0", "createSurface": surface}])
        fields = [{"id": c["id"], "component": c["component"], "required": c.get("required"), "binding": c.get("value")} for c in surface["components"] if c.get("value")]
        forms = [c for c in surface["components"] if c["component"] == "form"]
        checks.append({"surfaceId": surface["surfaceId"], "semanticValidation": "PASS", "fields": fields,
            "forms": forms, "components": [c["component"] for c in surface["components"]]})
    trace["validation"] = checks
    trace["providerCallCount"] = len(trace["providerCalls"])
    trace["successfulProviderCalls"] = sum(bool(call.get("success")) for call in trace["providerCalls"])
    trace["finishedUtc"] = datetime.now(UTC).isoformat()
    save()
    for index, request in enumerate(trace["modelRequests"]):
        (OUTPUT / f"LIVE_A2UI_ATTEMPT_{attempt}.system_{index + 1}.actual.md").write_text(request["systemInstruction"], encoding="utf-8")
    print(json.dumps({"evidence": str(file), "status": response.status_code,
        "routing": trace["routing"], "surfaces": len(surfaces), "forms": sum(len(c["forms"]) for c in checks),
        "providerCalls": trace["providerCallCount"], "tools": [t["name"] for t in trace["tools"]]}, ensure_ascii=True))

try:
    asyncio.run(main())
except Exception as exc:
    trace["fatalError"] = clean_error(exc)
    save()
    print(json.dumps({"evidence": str(file), "error": clean_error(exc)}, ensure_ascii=True))
    raise SystemExit(1)
