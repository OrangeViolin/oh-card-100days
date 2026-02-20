import hashlib
import json
import os
import random
import secrets
from datetime import datetime, date
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

DATA_DIR = Path(os.environ.get("APP_DATA_DIR", "/app/app_data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

CARDS_FILE = Path(__file__).parent / "data" / "cards.json"
USERS_FILE = DATA_DIR / "users.json"

TOTAL_CARDS = 100
TOTAL_DAYS = 100

FOUR_QUESTIONS = [
    "你看到什么",
    "你想到什么",
    "你感受到什么",
    "你有什么发现",
]

with open(CARDS_FILE, "r", encoding="utf-8") as f:
    CARDS = json.load(f)

LLM_API_KEY = os.environ.get("LLM_API_KEY", "")
LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1")
MODEL_CHAT = os.environ.get("LLM_MODEL_CHAT", "gpt-4o-mini")


# ========== User Management ==========

def load_users() -> dict:
    if USERS_FILE.exists():
        with open(USERS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_users(users: dict):
    with open(USERS_FILE, "w", encoding="utf-8") as f:
        json.dump(users, f, ensure_ascii=False, indent=2)


def hash_password(password: str, salt: str) -> str:
    return hashlib.sha256((salt + password).encode()).hexdigest()


def get_user_data_file(username: str) -> Path:
    safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in username)
    return DATA_DIR / f"user_{safe}.json"


async def get_current_user(request: Request) -> str:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(401, "未登录")
    token = auth[7:]
    users = load_users()
    for username, info in users.items():
        if info.get("token") == token:
            return username
    raise HTTPException(401, "登录已过期，请重新登录")


def load_user_data(username: str) -> dict:
    f = get_user_data_file(username)
    if f.exists():
        with open(f, "r", encoding="utf-8") as fh:
            return json.load(fh)
    return {
        "start_date": None,
        "current_day": 0,
        "stars": 0,
        "streak": 0,
        "records": [],
        "achievements": [],
        "card_schedule": [],
    }


def save_user_data(username: str, data: dict):
    f = get_user_data_file(username)
    with open(f, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)


def generate_card_schedule() -> list:
    ids = list(range(1, TOTAL_CARDS + 1))
    random.shuffle(ids)
    return ids


ACHIEVEMENTS = [
    {"id": "first_step", "name": "初窥门径", "desc": "完成第1天练习", "icon": "🌱", "condition": 1},
    {"id": "week_1", "name": "七日筑基", "desc": "连续完成7天练习", "icon": "🌿", "condition": 7},
    {"id": "half_month", "name": "半月有成", "desc": "完成15天练习", "icon": "☘️", "condition": 15},
    {"id": "stage_1", "name": "筑基圆满", "desc": "完成第一阶段30天", "icon": "🌲", "condition": 30},
    {"id": "stage_2", "name": "觉察深化", "desc": "完成第二阶段60天", "icon": "🌳", "condition": 60},
    {"id": "master", "name": "百日筑基", "desc": "完成全部100天练习", "icon": "👑", "condition": 100},
]


class UserAuth(BaseModel):
    username: str = Field(min_length=2, max_length=20)
    password: str = Field(min_length=4, max_length=50)


class PracticeRecord(BaseModel):
    day: int = Field(ge=1, le=100)
    card_id: int = Field(ge=1, le=100)
    q_see: str = Field(max_length=2000)
    q_think: str = Field(max_length=2000)
    q_feel: str = Field(max_length=2000)
    q_discover: str = Field(max_length=2000)


class DiscoveryToggle(BaseModel):
    day: int = Field(ge=1, le=100)


# ========== Auth Endpoints ==========

@app.post("/api/register")
async def register(auth: UserAuth):
    users = load_users()
    if auth.username in users:
        raise HTTPException(400, "用户名已存在")
    salt = secrets.token_hex(16)
    pw_hash = hash_password(auth.password, salt)
    token = secrets.token_hex(32)
    users[auth.username] = {
        "password_hash": pw_hash,
        "salt": salt,
        "token": token,
        "created_at": datetime.now().isoformat(),
    }
    save_users(users)
    return {"token": token, "username": auth.username}


@app.post("/api/login")
async def login(auth: UserAuth):
    users = load_users()
    user = users.get(auth.username)
    if not user:
        raise HTTPException(400, "用户名或密码错误")
    if hash_password(auth.password, user["salt"]) != user["password_hash"]:
        raise HTTPException(400, "用户名或密码错误")
    token = secrets.token_hex(32)
    user["token"] = token
    save_users(users)
    return {"token": token, "username": auth.username}


@app.get("/api/me")
async def me(username: str = Depends(get_current_user)):
    return {"username": username}


# ========== Page ==========

@app.get("/", response_class=HTMLResponse)
async def index():
    with open(Path(__file__).parent / "static" / "index.html", "r", encoding="utf-8") as f:
        return f.read()


app.mount("/static", StaticFiles(directory=Path(__file__).parent / "static"), name="static")


# ========== Public API ==========

@app.get("/api/questions")
async def get_questions():
    return FOUR_QUESTIONS


@app.get("/api/cards")
async def get_cards():
    return CARDS


@app.get("/api/card/{card_id}")
async def get_card(card_id: int):
    if card_id < 1 or card_id > TOTAL_CARDS:
        raise HTTPException(400, f"卡牌ID必须在1-{TOTAL_CARDS}之间")
    card = next((c for c in CARDS if c["id"] == card_id), None)
    if not card:
        raise HTTPException(404, "卡牌未找到")
    return card


# ========== User API (requires auth) ==========

@app.get("/api/today-card")
async def get_today_card(username: str = Depends(get_current_user)):
    data = load_user_data(username)
    if not data["card_schedule"]:
        data["card_schedule"] = generate_card_schedule()
        save_user_data(username, data)

    current_day = len(data["records"]) + 1
    if current_day > TOTAL_DAYS:
        current_day = TOTAL_DAYS

    card_id = data["card_schedule"][current_day - 1]
    card = next((c for c in CARDS if c["id"] == card_id), None)
    return {"day": current_day, "card": card}


@app.get("/api/progress")
async def get_progress(username: str = Depends(get_current_user)):
    data = load_user_data(username)
    completed_days = len(data["records"])
    stage = 1 if completed_days < 30 else (2 if completed_days < 60 else 3)
    return {
        "current_day": completed_days + 1 if completed_days < TOTAL_DAYS else TOTAL_DAYS,
        "completed_days": completed_days,
        "stars": data["stars"],
        "streak": data["streak"],
        "stage": stage,
        "achievements": data["achievements"],
        "start_date": data["start_date"],
        "has_schedule": len(data.get("card_schedule", [])) > 0,
    }


@app.get("/api/records")
async def get_records(username: str = Depends(get_current_user)):
    data = load_user_data(username)
    return data["records"]


@app.get("/api/record/{day}")
async def get_record(day: int, username: str = Depends(get_current_user)):
    data = load_user_data(username)
    record = next((r for r in data["records"] if r["day"] == day), None)
    if not record:
        raise HTTPException(404, "未找到该天记录")
    return record


@app.post("/api/practice")
async def submit_practice(record: PracticeRecord, username: str = Depends(get_current_user)):
    data = load_user_data(username)
    if not data["start_date"]:
        data["start_date"] = date.today().isoformat()
    if not data["card_schedule"]:
        data["card_schedule"] = generate_card_schedule()

    existing = next((r for r in data["records"] if r["day"] == record.day), None)
    if existing:
        raise HTTPException(400, "该天已有记录")

    card = next((c for c in CARDS if c["id"] == record.card_id), None)
    new_record = {
        "day": record.day,
        "card_id": record.card_id,
        "card_image": card["image"] if card else "",
        "q_see": record.q_see,
        "q_think": record.q_think,
        "q_feel": record.q_feel,
        "q_discover": record.q_discover,
        "is_discovery": False,
        "created_at": datetime.now().isoformat(),
    }
    data["records"].append(new_record)
    data["current_day"] = max(data.get("current_day", 0), record.day)
    data["stars"] += 1

    days_completed = sorted([r["day"] for r in data["records"]])
    streak = 0
    for i in range(len(days_completed) - 1, -1, -1):
        if days_completed[i] == data["current_day"] - (len(days_completed) - 1 - i):
            streak += 1
        else:
            break
    data["streak"] = streak
    if streak > 0 and streak % 7 == 0:
        data["stars"] += 1

    completed = len(data["records"])
    for ach in ACHIEVEMENTS:
        if ach["id"] not in data["achievements"] and completed >= ach["condition"]:
            data["achievements"].append(ach["id"])

    save_user_data(username, data)

    new_achs = [a for a in ACHIEVEMENTS if a["id"] in data["achievements"] and a["condition"] == completed]
    return {"success": True, "stars": data["stars"], "streak": data["streak"], "new_achievements": new_achs}


@app.post("/api/toggle-discovery")
async def toggle_discovery(toggle: DiscoveryToggle, username: str = Depends(get_current_user)):
    data = load_user_data(username)
    record = next((r for r in data["records"] if r["day"] == toggle.day), None)
    if not record:
        raise HTTPException(404, "未找到该天记录")
    record["is_discovery"] = not record.get("is_discovery", False)
    save_user_data(username, data)
    return {"success": True, "is_discovery": record["is_discovery"]}


@app.get("/api/discoveries")
async def get_discoveries(username: str = Depends(get_current_user)):
    data = load_user_data(username)
    return [r for r in data["records"] if r.get("is_discovery")]


@app.get("/api/achievements")
async def get_achievements_list(username: str = Depends(get_current_user)):
    data = load_user_data(username)
    result = []
    for ach in ACHIEVEMENTS:
        result.append({**ach, "unlocked": ach["id"] in data["achievements"]})
    return result


@app.get("/api/ai-feedback")
async def ai_feedback(request: Request, username: str = Depends(get_current_user)):
    day = request.query_params.get("day")
    text = request.query_params.get("text", "")
    if not text or len(text) > 8000:
        raise HTTPException(400, "文本内容无效")
    if not LLM_API_KEY:
        return {"feedback": _local_feedback(int(day) if day else 1)}

    try:
        from openai import AsyncOpenAI, RateLimitError, AuthenticationError, APIStatusError, APIConnectionError
        client = AsyncOpenAI(api_key=LLM_API_KEY, base_url=LLM_BASE_URL)
        resp = await client.chat.completions.create(
            model=MODEL_CHAT,
            max_tokens=2048,
            messages=[
                {"role": "system", "content": "你是一位温暖的心理引导师。用户正在进行OH卡自我觉察练习，每天看一张OH卡并回答四个问题：你看到什么、你想到什么、你感受到什么、你有什么发现。请根据用户的回答，给出简短(150字以内)、温暖、有启发性的反馈。不要评判，只是温柔地引导觉察。"},
                {"role": "user", "content": f"第{day}天练习，我的回答：{text}"}
            ]
        )
        return {"feedback": resp.choices[0].message.content}
    except RateLimitError:
        raise HTTPException(429, "AI服务请求频率限制，请稍后再试")
    except (AuthenticationError, APIConnectionError):
        return {"feedback": _local_feedback(int(day) if day else 1)}
    except APIStatusError as e:
        raise HTTPException(e.status_code, f"AI服务错误: {e.message}")
    except Exception:
        return {"feedback": _local_feedback(int(day) if day else 1)}


def _local_feedback(day: int) -> str:
    feedbacks = [
        "感谢你今天的练习，每一次凝视都是与内心的对话。",
        "你的觉察力在不断成长，继续保持这份对自己的关注。",
        "今天的练习很有深度，你正在建立与内在自我更深的连接。",
        "每一天的坚持都在为你的内在世界添砖加瓦。",
        "你的投射展现了丰富的内心世界，继续探索吧。",
        "你正在学会用全新的视角重新看世界，这是一份珍贵的礼物。",
        "每张卡牌都是一面镜子，映照出你内心最真实的样子。",
    ]
    return feedbacks[day % len(feedbacks)]


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
