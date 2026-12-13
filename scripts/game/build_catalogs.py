import json
import os
import re
import hashlib

GDD_TXT = r"C:\Users\Dat Nguyen\.gemini\antigravity\brain\6850db17-43a5-4046-a00d-7137b587a0de\scratch\gdd_v6.txt"
FE_OUT = r"d:\TKD_Van_Quan\TaekLink-web\src\features\game\catalog\data"
BE_OUT = r"D:\TKD_Van_Quan\ai-receptionist-web-be-java\src\main\resources\game\catalog"

os.makedirs(FE_OUT, exist_ok=True)
os.makedirs(BE_OUT, exist_ok=True)

PUBLIC_DIR = r"d:\TKD_Van_Quan\TaekLink-web\public"

def find_asset_path(folder, prefix):
    full = os.path.join(PUBLIC_DIR, folder)
    if os.path.isdir(full):
        for root, _, files in os.walk(full):
            for fn in sorted(files):
                if fn.startswith(prefix + "_") or fn == f"{prefix}.png":
                    rel = os.path.relpath(os.path.join(root, fn), PUBLIC_DIR).replace("\\", "/")
                    return f"/{rel}"
    return f"/{folder}/{prefix}.png"

def write_catalog(name, data):
    raw = json.dumps(data, ensure_ascii=False, indent=2)
    for out_dir in (FE_OUT, BE_OUT):
        p = os.path.join(out_dir, f"{name}.json")
        with open(p, "w", encoding="utf-8") as f:
            f.write(raw + "\n")
    h = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12]
    print(f"Wrote {name}.json ({len(raw)} bytes, sha256:{h})")

# 1. Companions & Commander visuals
companions = {
    "version": "6.0.0",
    "commander": {
        "gameplayId": "CH",
        "visuals": [
            {"visualId": "P01", "name": "Chỉ huy Nam", "gender": "MALE", "assetDir": "p01_commander_male"},
            {"visualId": "P02", "name": "Chỉ huy Nữ", "gender": "FEMALE", "assetDir": "p02_commander_female"},
        ],
        "baseFormulas": {
            "hp": "550 + 5 * max(20, e)",
            "atk": "120 + 3 * max(20, s)",
            "def": "30 + floor(0.6 * max(20, k))",
            "spd": "35 + floor(0.5 * max(20, v))",
            "critPct": "5 + 0.12 * max(20, t)",
            "evadePct": "2 + 0.10 * max(20, f)",
        },
        "accountLevelCap": 50,
    },
    "levelCapsByStage": [
        {"minStageCleared": 0, "maxLevel": 3},
        {"minStageCleared": 5, "maxLevel": 6},
        {"minStageCleared": 10, "maxLevel": 10},
        {"minStageCleared": 20, "maxLevel": 15},
        {"minStageCleared": 30, "maxLevel": 20},
    ],
    "companions": [
        {"id": "H01", "name": "Minh Phong", "rarity": "WHITE", "role": "ATTACKER", "baseHp": 520, "atkWeight": 82, "baseDef": 30, "baseSpd": 65, "unlockStage": 0, "costG": 0, "assetDir": "h01_minh_phong", "passiveKey": "H01_BASIC_DMG_15", "passiveDesc": "Đòn thường ×1,15; không áp lên thẻ."},
        {"id": "H02", "name": "Thiết Sơn", "rarity": "WHITE", "role": "GUARDIAN", "baseHp": 850, "atkWeight": 55, "baseDef": 65, "baseSpd": 30, "unlockStage": 0, "costG": 0, "assetDir": "h02_thiet_son", "passiveKey": "H02_FRONT_DR15_GUARD_LINK", "passiveDesc": "Hàng trước giảm 15% sát thương; đòn thường gắn bảo vệ đồng minh HP% thấp nhất (1 hit, chuyển 30%)."},
        {"id": "H03", "name": "Thanh Vân", "rarity": "WHITE", "role": "SUPPORT", "baseHp": 580, "atkWeight": 60, "baseDef": 40, "baseSpd": 48, "unlockStage": 0, "costG": 0, "assetDir": "h03_thanh_van", "passiveKey": "H03_END_ROUND_HEAL_4", "passiveDesc": "Cuối vòng hồi 4% HPmax cho đồng minh sống thấp HP%."},
        {"id": "H04", "name": "Lam Vũ", "rarity": "GREEN", "role": "SPEED", "baseHp": 560, "atkWeight": 88, "baseDef": 35, "baseSpd": 72, "unlockStage": 5, "costG": 1500, "assetDir": "h04_lam_vu", "passiveKey": "H04_BASIC_CRIT_12", "passiveDesc": "Đòn thường +12 điểm % crit; không cộng trên thẻ."},
        {"id": "H05", "name": "Bạch Ngọc", "rarity": "BLUE", "role": "GUARDIAN", "baseHp": 880, "atkWeight": 60, "baseDef": 68, "baseSpd": 34, "unlockStage": 5, "costG": 2200, "assetDir": "h05_bach_ngoc", "passiveKey": "H05_ROUND_1_4_7_FRONT_SHIELD_8", "passiveDesc": "Đầu vòng 1,4,7…: khiên 8% HPmax cho từng đồng minh hàng trước còn sống."},
        {"id": "H06", "name": "Hỏa Linh", "rarity": "PURPLE", "role": "FINISHER", "baseHp": 610, "atkWeight": 102, "baseDef": 38, "baseSpd": 55, "unlockStage": 10, "costG": 3200, "assetDir": "h06_hoa_linh", "passiveKey": "H06_BASIC_EXECUTE_35_DMG_20", "passiveDesc": "Đòn thường +20% nếu đối thủ dưới 35% HP."},
        {"id": "H07", "name": "Mộc An", "rarity": "PURPLE", "role": "HEALER", "baseHp": 670, "atkWeight": 65, "baseDef": 48, "baseSpd": 45, "unlockStage": 10, "costG": 3200, "assetDir": "h07_moc_an", "passiveKey": "H07_CARD_HEAL_MULT_20", "passiveDesc": "Hồi từ thẻ do mình dùng ×1,20, không tăng nội tại khác."},
        {"id": "H08", "name": "Lôi Khang", "rarity": "ORANGE", "role": "CONTROL", "baseHp": 650, "atkWeight": 96, "baseDef": 42, "baseSpd": 68, "unlockStage": 15, "costG": 4800, "assetDir": "h08_loi_khang", "passiveKey": "H08_BASIC_ATK_DOWN_8", "passiveDesc": "Đòn thường gắn suy yếu ATK địch 8% đến cuối vòng (không SPD)."},
        {"id": "H09", "name": "Nguyệt Chi", "rarity": "PINK", "role": "SUPPORT", "baseHp": 700, "atkWeight": 76, "baseDef": 50, "baseSpd": 58, "unlockStage": 15, "costG": 5800, "assetDir": "h09_nguyet_chi", "passiveKey": "H09_ROUND_3_5_7_TEAM_SHIELD_5", "passiveDesc": "Đầu vòng 3,5,7… khiên 5% HPmax mỗi đồng minh sống."},
    ],
    "defaultFormation": [
        {"slot": 0, "row": "FRONT", "unitId": "H02"},
        {"slot": 1, "row": "FRONT", "unitId": "CH"},
        {"slot": 2, "row": "BACK", "unitId": "H01"},
        {"slot": 3, "row": "BACK", "unitId": "H03"},
    ]
}
write_catalog("companions", companions)

# 2. Cards C01-C36
cards_raw = [
    ("C01","Đá trước","WHITE","T",1,0,"ATTACK","ENEMY",0,0,False,[{"op":"HIT","mult":1.2}],"H_FRONT_KICK","IMPACT","HIT_LIGHT"),
    ("C02","Đá vòng cầu","WHITE","T",1,0,"ATTACK","ENEMY",0,0,False,[{"op":"HIT","mult":1.3}],"H_ROUND_KICK","SLASH","HIT_LIGHT"),
    ("C03","Đấm thẳng","WHITE","T",1,0,"ATTACK","ENEMY",0,0,False,[{"op":"HIT","mult":1.15,"pen":0.10}],"H_STRAIGHT_PUNCH","IMPACT","HIT_LIGHT"),
    ("C04","Thủ thế","WHITE","P",1,0,"REPLACE","SELF",0,0,False,[{"op":"SHIELD","ratio":0.15}],"H_GUARD","SHIELD","BLOCK"),
    ("C05","Hồi sức","WHITE","H",2,0,"REPLACE","SELF",0,0,False,[{"op":"HEAL","ratio":0.20}],"H_CAST_HEAL","HEAL","HEAL"),
    ("C06","Bước lướt","WHITE","S",1,0,"TACTICAL","SELF",0,0,False,[{"op":"EVADE","magnitude":0.05,"duration":0},{"op":"SPD_UP","magnitude":0.10,"duration":1}],"H_DASH","AURA","BUFF"),
    ("C07","Đá ngang","GREEN","T",2,0,"ATTACK","ENEMY",0,0,False,[{"op":"HIT","mult":1.8}],"H_SIDE_KICK","IMPACT","HIT_HEAVY"),
    ("C08","Phản đòn","GREEN","P",1,1,"REPLACE","SELF",0,0,False,[{"op":"SHIELD","ratio":0.10},{"op":"COUNTER","mult":0.50,"duration":0}],"H_GUARD","COUNTER","BLOCK"),
    ("C09","Tập trung","GREEN","S",1,0,"TACTICAL","ALLY",0,0,False,[{"op":"ATK_UP","magnitude":0.20,"duration":0}],"H_CAST_BUFF","AURA","BUFF"),
    ("C10","Tiếp sức","GREEN","H",1,0,"REPLACE","ALLY",0,0,False,[{"op":"HEAL","ratio":0.10}],"H_CAST_HEAL","HEAL","HEAL"),
    ("C11","Đỡ thấp","WHITE","P",1,0,"REPLACE","SELF",0,0,False,[{"op":"DR","magnitude":0.25,"duration":0},{"op":"TAUNT","duration":0}],"H_GUARD","TAUNT","BLOCK"),
    ("C12","Khích lệ","GREEN","S",2,1,"TACTICAL","TEAM",0,0,False,[{"op":"ATK_UP","magnitude":0.10,"duration":0}],"H_CAST_BUFF","AURA","BUFF"),
    ("C13","Liên hoàn cước","BLUE","T",2,1,"ATTACK","ENEMY",3,950,False,[{"op":"HIT","mult":1.0},{"op":"HIT","mult":1.0}],"H_DOUBLE_KICK","SLASH","HIT_LIGHT"),
    ("C14","Xuyên giáp","BLUE","T",2,1,"ATTACK","ENEMY",3,950,False,[{"op":"HIT","mult":1.7,"pen":0.40}],"H_PIERCE_KICK","PIERCE","HIT_HEAVY"),
    ("C15","Hộ thể","BLUE","P",2,1,"REPLACE","SELF",3,950,False,[{"op":"SHIELD","ratio":0.30}],"H_CAST_SHIELD","SHIELD","BLOCK"),
    ("C16","Thanh tâm","BLUE","H",1,1,"REPLACE","ALLY",3,950,False,[{"op":"HEAL","ratio":0.08},{"op":"CLEANSE","count":1}],"H_CAST_HEAL","CLEANSE","HEAL"),
    ("C17","Bẻ nhịp","BLUE","K",1,1,"TACTICAL","ENEMY",3,950,False,[{"op":"ATK_DOWN","magnitude":0.15,"duration":0}],"H_CAST_DEBUFF","DEBUFF","DEBUFF"),
    ("C18","Vân bộ","BLUE","S",1,1,"TACTICAL","SELF",3,950,False,[{"op":"EVADE","magnitude":0.15,"duration":0}],"H_DASH","AURA","BUFF"),
    ("C19","Lôi cước","PURPLE","T",2,2,"ATTACK","ENEMY",10,1800,False,[{"op":"HIT","mult":2.1,"onHit":{"key":"DEF_DOWN","magnitude":0.15,"duration":0}}],"H_LIGHTNING_KICK","LIGHTNING","HIT_HEAVY"),
    ("C20","Thiết bích","PURPLE","P",2,2,"REPLACE","TEAM",10,1800,False,[{"op":"SHIELD","ratio":0.12}],"H_CAST_SHIELD","SHIELD","BLOCK"),
    ("C21","Mộc hồi","PURPLE","H",2,2,"REPLACE","TEAM",10,1800,False,[{"op":"HEAL","ratio":0.12}],"H_CAST_HEAL","HEAL","HEAL"),
    ("C22","Tĩnh tâm","PURPLE","S",1,1,"TACTICAL","ALLY",10,1800,False,[{"op":"CRIT_UP","magnitude":0.15,"duration":0}],"H_CAST_BUFF","AURA","BUFF"),
    ("C23","Khóa nhịp","PURPLE","K",2,3,"REPLACE","ENEMY",10,1800,False,[{"op":"STUN","duration":0}],"H_CAST_DEBUFF","STUN","DEBUFF"),
    ("C24","Phá khiên","PURPLE","T",2,2,"ATTACK","ENEMY",10,1800,False,[{"op":"BREAK"},{"op":"HIT","mult":1.4}],"H_BREAK_STRIKE","BREAK","SHIELD_BREAK"),
    ("C25","Hỏa luân","ORANGE","T",3,2,"ATTACK","ENEMY",20,3400,True,[{"op":"HIT","mult":0.9},{"op":"HIT","mult":0.9},{"op":"HIT","mult":0.9}],"H_TRIPLE_KICK","FIRE","HIT_HEAVY"),
    ("C26","Long hộ","ORANGE","P",3,3,"REPLACE","TEAM",20,3400,False,[{"op":"SHIELD","ratio":0.20}],"H_CAST_SHIELD","SHIELD","BLOCK"),
    ("C27","Hồi xuân","ORANGE","H",3,3,"REPLACE","TEAM",20,3400,False,[{"op":"HEAL","ratio":0.20}],"H_CAST_HEAL","HEAL","HEAL"),
    ("C28","Lôi trận","ORANGE","K",3,2,"ATTACK","ENEMY",20,3400,False,[{"op":"HIT","mult":1.5,"onHit":{"key":"ATK_DOWN","magnitude":0.25,"duration":0}}],"H_POWER_CAST","LIGHTNING","HIT_HEAVY"),
    ("C29","Nguyệt ảnh","PINK","S",2,2,"TACTICAL","SELF",20,4800,False,[{"op":"CRIT_UP","magnitude":0.20,"duration":0},{"op":"EVADE","magnitude":0.10,"duration":0}],"H_CAST_BUFF","AURA","BUFF"),
    ("C30","Băng tâm","PINK","P",3,3,"REPLACE","TEAM",20,4800,False,[{"op":"DR","magnitude":0.35,"duration":0}],"H_CAST_SHIELD","DR","BLOCK"),
    ("C31","Phượng vũ","PINK","T",3,3,"ATTACK","ENEMY",20,4800,True,[{"op":"HIT","mult":2.7,"pen":0.25}],"H_PHOENIX_KICK","FIRE","CRITICAL"),
    ("C32","Tinh quang","PINK","H",3,3,"REPLACE","TEAM",20,4800,False,[{"op":"HEAL","ratio":0.15},{"op":"CLEANSE","count":1}],"H_CAST_HEAL","CLEANSE","HEAL"),
    ("C33","Long quyền","RED","T",3,3,"ATTACK","ENEMY",30,7000,True,[{"op":"HIT","mult":3.0,"penIfShield":0.15}],"H_DRAGON_PUNCH","PIERCE","CRITICAL"),
    ("C34","Thiên hộ","RED","P",3,3,"REPLACE","TEAM",30,7000,False,[{"op":"SHIELD","ratio":0.25}],"H_CAST_SHIELD","SHIELD","BLOCK"),
    ("C35","Hợp nhất","RED","S",3,3,"TACTICAL","TEAM",30,7000,False,[{"op":"ATK_UP","magnitude":0.25,"duration":0}],"H_CAST_BUFF","AURA","BUFF"),
    ("C36","Bình minh","RED","H",3,3,"REPLACE","TEAM",30,7000,False,[{"op":"HEAL","ratio":0.25}],"H_CAST_HEAL","HEAL","HEAL"),
]
cards = {
    "version": "6.0.0",
    "maxDeckSize": 12,
    "minAttackCards": 3,
    "minDefenseOrHealCards": 2,
    "roundEnergy": 3,
    "maxCardLevel": 5,
    "cards": [
        {
            "id": cid, "name": name, "rarity": rar, "category": cat,
            "costNl": nl, "cooldown": cd, "actionType": act, "targetType": tgt,
            "unlockStage": ust, "costG": cg, "costJ": 8 if rar == "RED" else 0,
            "commanderOnly": ch_only, "program": prog,
            "clipAlias": clip, "vfxId": vfx, "sfxId": sfx,
            "artPath": find_asset_path("cards", cid)
        }
        for (cid, name, rar, cat, nl, cd, act, tgt, ust, cg, ch_only, prog, clip, vfx, sfx) in cards_raw
    ],
    "archetypeDecks": [
        {"id": "STARTER", "name": "Tân thủ", "cardIds": [f"C{i:02d}" for i in range(1, 13)], "unlockStage": 0},
        {"id": "FAST_ATK", "name": "Tấn công nhanh", "cardIds": ["C01","C02","C03","C04","C05","C07","C09","C10","C12","C13","C14","C17"], "unlockStage": 3},
        {"id": "GUARDIAN", "name": "Hộ vệ", "cardIds": ["C01","C02","C07","C04","C05","C08","C10","C11","C15","C17","C20","C21"], "unlockStage": 10},
        {"id": "HEALER", "name": "Hồi phục", "cardIds": ["C01","C02","C07","C04","C05","C09","C10","C13","C16","C17","C20","C21"], "unlockStage": 10},
        {"id": "BREAKER", "name": "Phá giáp", "cardIds": ["C01","C02","C03","C04","C05","C09","C12","C13","C14","C19","C20","C24"], "unlockStage": 10},
    ]
}
write_catalog("cards", cards)

# 3. Equipment E01-E24 + 6 Sets + 7 Rarities
equip_raw = [
    ("E01","Võ phục Trắng","KH","BODY","HP",9357,300,3),
    ("E02","Đai Khởi Hành","KH","BELT","DEF",9250,300,3),
    ("E03","Găng Tập Luyện","KH","GLOVE","ATK",9478,300,3),
    ("E04","Giày Linh Hoạt","KH","SHOE","SPD",9250,300,3),
    ("E05","Võ phục Bền Bỉ","BV","BODY","HP",9571,650,10),
    ("E06","Đai Hộ Thể","BV","BELT","DEF",9475,650,10),
    ("E07","Găng Phản Kích","BV","GLOVE","ATK",9739,650,10),
    ("E08","Giày Lướt Gió","BV","SHOE","SPD",9550,650,10),
    ("E09","Võ phục Hắc Long","HL","BODY","HP",9829,1200,20),
    ("E10","Đai Thiết Vệ","HL","BELT","DEF",9700,1200,20),
    ("E11","Găng Lôi Vũ","HL","GLOVE","ATK",10000,1200,20),
    ("E12","Giày Vân Hành","HL","SHOE","SPD",9850,1200,20),
    ("E13","Võ phục Phong Hành","PH","BODY","HP",9314,800,10),
    ("E14","Đai Phong Hành","PH","BELT","DEF",9175,800,10),
    ("E15","Găng Phong Hành","PH","GLOVE","ATK",9348,800,10),
    ("E16","Giày Phong Hành","PH","SHOE","SPD",10000,800,10),
    ("E17","Võ phục Mộc Sinh","MS","BODY","HP",9743,1000,15),
    ("E18","Đai Mộc Sinh","MS","BELT","DEF",9400,1000,15),
    ("E19","Găng Mộc Sinh","MS","GLOVE","ATK",9413,1000,15),
    ("E20","Giày Mộc Sinh","MS","SHOE","SPD",9400,1000,15),
    ("E21","Võ phục Thiết Vệ","TV","BODY","HP",10000,1200,20),
    ("E22","Đai Thiết Giáp","TV","BELT","DEF",10000,1200,20),
    ("E23","Găng Thiết Vệ","TV","GLOVE","ATK",9283,1200,20),
    ("E24","Giày Thiết Vệ","TV","SHOE","SPD",9250,1200,20),
]
equipment = {
    "version": "6.0.0",
    "rarities": [
        {"rank": 1, "code": "WHITE", "name": "Trắng", "color": "#B5BCC9", "minRateBp": 400, "maxRateBp": 580},
        {"rank": 2, "code": "GREEN", "name": "Xanh", "color": "#38B36E", "minRateBp": 635, "maxRateBp": 815},
        {"rank": 3, "code": "BLUE", "name": "Lam", "color": "#4A91E2", "minRateBp": 870, "maxRateBp": 1050},
        {"rank": 4, "code": "PURPLE", "name": "Tím", "color": "#9162D5", "minRateBp": 1105, "maxRateBp": 1285},
        {"rank": 5, "code": "ORANGE", "name": "Cam", "color": "#E19A36", "minRateBp": 1340, "maxRateBp": 1520},
        {"rank": 6, "code": "PINK", "name": "Hồng", "color": "#DB649C", "minRateBp": 1575, "maxRateBp": 1755},
        {"rank": 7, "code": "RED", "name": "Đỏ", "color": "#D84348", "minRateBp": 1810, "maxRateBp": 1990},
    ],
    "sets": [
        {"setId": "KH", "name": "Khởi hành", "bonus2": "+2 điểm % né", "bonus4": "Đầu trận khiên 8% HPmax"},
        {"setId": "BV", "name": "Bền bỉ", "bonus2": "Giảm sát thương 3%", "bonus4": "Giảm thêm 3% sát thương khi HP<50%"},
        {"setId": "HL", "name": "Hắc Long", "bonus2": "+3 điểm % crit", "bonus4": "Đòn thường ×1,10 khi địch HP<35%"},
        {"setId": "PH", "name": "Phong Hành", "bonus2": "+3 điểm % né", "bonus4": "Đòn thường đầu vòng 1,4,7… +8% sát thương"},
        {"setId": "MS", "name": "Mộc Sinh", "bonus2": "Hồi từ thẻ do chỉ huy dùng ×1,08", "bonus4": "Đầu vòng 3,6,9… tự hồi 4% HPmax"},
        {"setId": "TV", "name": "Thiết Vệ", "bonus2": "Giảm sát thương 4%", "bonus4": "Đầu vòng 1,4,7… tự khiên 6% HPmax"},
    ],
    "items": [
        {
            "id": eid, "name": name, "setId": sid, "slot": slot, "statKey": skey,
            "weightBp": wbp, "costG": cg, "unlockStage": ust,
            "iconPath": find_asset_path("equipment", eid)
        }
        for (eid, name, sid, slot, skey, wbp, cg, ust) in equip_raw
    ]
}
write_catalog("equipment", equipment)

# 4. Campaign S01-S30
stages_raw = [
    (1,"S01","CH01","Mầm Gió","N_SMALL",735,60,22,"A","Dùng thẻ tấn công",10,160,False,None),
    (2,"S02","CH01","Chim Sẻ Gió","N_BIRD",820,65,24,"B","Đọc intent AOE",10,170,False,None),
    (3,"S03","CH01","Hộ Vệ Tre","N_HUMANOID",905,70,26,"C","Hiểu khiên",10,180,False,None),
    (4,"S04","CH01","Sói Đồng","N_QUAD",990,75,28,"D","Chuẩn bị phòng thủ trước tích lực",10,190,False,None),
    (5,"S05","CH01","Kỵ Sĩ Lá","N_HUMANOID",1075,80,30,"F","Bảo vệ hàng sau",10,200,False,None),
    (6,"S06","CH01","Đá Lăn","N_GOLEM",1160,85,32,"G","Tận dụng xuyên giáp",10,210,False,None),
    (7,"S07","CH01","Cú Đêm","N_BIRD",1245,90,34,"I","Nhận biết né tránh",10,220,False,None),
    (8,"S08","CH01","Vệ Binh Gió","N_HUMANOID",1330,95,36,"H","Giải suy yếu",10,230,False,None),
    (9,"S09","CH01","Phong Ảnh","N_HUMANOID",1415,100,38,"M","Kết hợp khiên/hồi",10,240,False,None),
    (10,"S10","CH01","Phong Long","N_DRAGON",2000,125,40,"B1","Tổng hợp chương Gió",20,600,True,"C13"),
    (11,"S11","CH02","Mầm Đá","N_SMALL",1585,110,42,"E","Đánh qua hồi/khiên",10,260,False,None),
    (12,"S12","CH02","Bọ Giáp","N_SMALL",1670,115,44,"G","Phá giáp",10,270,False,None),
    (13,"S13","CH02","Gấu Đá","N_QUAD",1755,120,46,"F","Taunt đúng lúc",10,280,False,None),
    (14,"S14","CH02","Vệ Binh Rêu","N_HUMANOID",1840,125,48,"H","Giảm ATK địch",10,290,False,None),
    (15,"S15","CH02","Thạch Ưng","N_BIRD",1925,130,50,"D","Chống đòn mạnh",10,300,False,None),
    (16,"S16","CH02","Tượng Đá","N_GOLEM",2010,135,52,"K","Dồn sát thương trước hồi",10,310,False,None),
    (17,"S17","CH02","Sói Thạch","N_QUAD",2095,140,54,"J","Xóa BURN",10,320,False,None),
    (18,"S18","CH02","Thiết Giáp","N_GOLEM",2180,145,56,"E","Phá khiên và dồn damage",10,330,False,None),
    (19,"S19","CH02","Thạch Ảnh","N_HUMANOID",2265,150,58,"M","Đọc chu kỳ 4 vòng",10,340,False,None),
    (20,"S20","CH02","Thạch Vương","N_GOLEM",2850,175,60,"B2","Boss phòng thủ",20,700,True,"C19"),
    (21,"S21","CH03","Tàn Lửa","N_SMALL",2435,160,62,"J","Quản lý BURN",10,360,False,None),
    (22,"S22","CH03","Hỏa Điểu","N_BIRD",2520,165,64,"I","Chọn cửa sổ né",10,370,False,None),
    (23,"S23","CH03","Cáo Lửa","N_QUAD",2605,170,66,"L","Kết thúc trước tăng ATK",10,380,False,None),
    (24,"S24","CH03","Hộ Vệ Tro","N_HUMANOID",2690,175,68,"H","Giải suy yếu đúng thứ tự",10,390,False,None),
    (25,"S25","CH03","Hỏa Lang","N_QUAD",2775,180,70,"F","Bảo vệ đồng minh",10,400,False,None),
    (26,"S26","CH03","Giáp Nham","N_GOLEM",2860,185,72,"E","Duy trì damage qua khiên",10,410,False,None),
    (27,"S27","CH03","Hỏa Ưng","N_BIRD",2945,190,74,"K","Chặn lợi thế hồi bằng dồn damage",10,420,False,None),
    (28,"S28","CH03","Vệ Binh Nham","N_HUMANOID",3030,195,76,"D","Phòng thủ lúc tích lực",10,430,False,None),
    (29,"S29","CH03","Hỏa Ảnh","N_HUMANOID",3115,200,78,"M","Kết hợp 4 hành vi",10,440,False,None),
    (30,"S30","CH03","Hỏa Long","N_DRAGON",3700,225,80,"B3","Tổng hợp chương Lửa",20,800,True,"C25"),
]
campaign = {
    "version": "6.0.0",
    "chapters": [
        {"id": "CH01", "name": "Chương 1 · Đồi Gió", "theme": "WIND", "bgPrefix": "ch01_doi_gio"},
        {"id": "CH02", "name": "Chương 2 · Rừng Đá", "theme": "STONE", "bgPrefix": "ch02_rung_da"},
        {"id": "CH03", "name": "Chương 3 · Tháp Lửa", "theme": "FIRE", "bgPrefix": "ch03_thap_lua"},
    ],
    "starMilestones": [
        {"stars": 15, "rewardG": 100, "rewardFragments": 2},
        {"stars": 30, "rewardG": 200, "rewardFragments": 4},
        {"stars": 60, "rewardG": 300, "rewardFragments": 6},
        {"stars": 90, "rewardG": 400, "rewardFragments": 8},
    ],
    "stages": [
        {
            "stageNumber": n, "enemyId": eid, "chapterId": ch, "enemyName": ename,
            "bodyFamily": fam, "hp": hp, "atk": atk, "def": df, "aiPattern": ai,
            "tacticalHint": hint, "stCost": st, "firstClearG": fg,
            "firstClearXp": 30 if is_boss else 10, "isChapterBoss": is_boss,
            "firstClearCardId": card_id, "maxRounds": 15
        }
        for (n, eid, ch, ename, fam, hp, atk, df, ai, hint, st, fg, is_boss, card_id) in stages_raw
    ]
}
write_catalog("campaign", campaign)

# 5. Monthly Bosses B01-B12
bosses_raw = [
    ("B01",1,"Hắc Long","N_DRAGON",1.10,1.00,"Dồn damage ở lượt tích lực; C20/C17 trước AOE.","Người chinh phục Hắc Long"),
    ("B02",2,"Băng Long","N_DRAGON",1.05,0.95,"C24 phá khiên, C16 xóa chậm.","Người chinh phục Băng Long"),
    ("B03",3,"Hỏa Phượng","N_BIRD",0.95,1.05,"Giữ hồi/khiên cho phase 2.","Người chinh phục Hỏa Phượng"),
    ("B04",4,"Thần Hộ Vệ","N_GOLEM",1.20,0.90,"C24/C14, damage sau lượt giáp.","Người chinh phục Thần Hộ Vệ"),
    ("B05",5,"Lôi Hổ","N_QUAD",0.95,1.10,"Taunt/DR, tránh dồn thẻ hồi sai người.","Người chinh phục Lôi Hổ"),
    ("B06",6,"Vân Ưng","N_BIRD",0.90,1.05,"Dùng buff/hồi khi né cao, tấn công lúc sơ hở.","Người chinh phục Vân Ưng"),
    ("B07",7,"Nguyệt Hồ","N_QUAD",1.00,1.00,"C16/C32, đòn thường khi NL thấp.","Người chinh phục Nguyệt Hồ"),
    ("B08",8,"Thạch Quy","N_GOLEM",1.25,0.85,"Phá khiên, tích cực đánh phase cuối.","Người chinh phục Thạch Quy"),
    ("B09",9,"Kim Sư","N_QUAD",0.95,1.05,"Không kéo dài trận bằng hồi vô hạn.","Người chinh phục Kim Sư"),
    ("B10",10,"Mộc Linh","N_HUMANOID",1.10,0.90,"Tập trung damage sau hồi.","Người chinh phục Mộc Linh"),
    ("B11",11,"Tinh Long","N_DRAGON",1.00,1.00,"Đổi chiến thuật theo intent.","Người chinh phục Tinh Long"),
    ("B12",12,"Thiên Phượng","N_BIRD",1.10,1.05,"Phá khiên, chuẩn bị đòn diện rộng, kết liễu.","Người chinh phục Thiên Phượng"),
]
monthly_bosses = {
    "version": "6.0.0",
    "difficulties": {
        "D1": {"name": "Dễ", "hp": 3000, "atk": 150, "def": 65, "rewardG": 300, "rewardFragments": 5, "maxRounds": 20},
        "D2": {"name": "Vừa", "hp": 4500, "atk": 200, "def": 85, "rewardG": 500, "rewardFragments": 10, "maxRounds": 20},
        "D3": {"name": "Khó", "hp": 6500, "atk": 260, "def": 105, "rewardG": 800, "rewardFragments": 15, "maxRounds": 20},
    },
    "bosses": [
        {
            "id": bid, "month": m, "name": name, "bodyFamily": fam,
            "hpMult": hpm, "atkMult": atkm, "counterHint": hint, "hardTitle": title
        }
        for (bid, m, name, fam, hpm, atkm, hint, title) in bosses_raw
    ]
}
write_catalog("monthly-bosses", monthly_bosses)

# 6. Missions V01-V24
missions = {
    "version": "6.0.0",
    "groups": [
        {"group": "LOGIN", "name": "Điểm danh hàng ngày", "points": 10, "rewardG": 20, "rewardXp": 10},
        {"group": "MOVE_L", "name": "Vận động nhẹ", "points": 10, "rewardG": 30, "rewardXp": 10},
        {"group": "MOVE_M", "name": "Vận động vừa", "points": 20, "rewardG": 60, "rewardXp": 20},
        {"group": "MOVE_H", "name": "Vận động nâng cao", "points": 30, "rewardG": 90, "rewardXp": 30},
        {"group": "QUIZ_BASIC", "name": "Kiến thức phổ thông", "points": 10, "rewardG": 30, "rewardXp": 10},
        {"group": "QUIZ_ADV", "name": "Kiến thức nâng cao", "points": 20, "rewardG": 60, "rewardXp": 20},
    ],
    "milestones": [
        {"points": 20, "rewardG": 20, "item": None},
        {"points": 40, "rewardG": 40, "item": None},
        {"points": 60, "rewardG": 60, "item": "ST_POTION_SMALL"},
        {"points": 100, "rewardG": 40, "item": "CARD_FRAGMENT", "qty": 2},
    ],
    "movementTemplates": [
        {"id": f"V{i:02d}", "group": ("MOVE_L" if i<=8 else ("MOVE_M" if i<=16 else "MOVE_H")),
         "mode": ["ALTERNATING","RHYTHM","STEP_KNEE","TWO_SETS","RED_GREEN","LEFT_RIGHT","HOLD_UP","CHANGE_PACE"][(i-1)%8],
         "name": ["Luân phiên","Nhịp đều","Bước nâng gối","Hai cụm","Đèn xanh – đỏ","Trái hay phải","Kiểm soát","Đổi nhịp"][(i-1)%8],
         "targetReps": 6 if i<=8 else (10 if i<=16 else 14),
         "durationSec": 60 if i<=8 else (75 if i<=16 else 90),
         "reviewStatus": "PENDING_REVIEW"}
        for i in range(1, 25)
    ]
}
write_catalog("missions", missions)

# 7. Parse 312 Knowledge Questions from gdd_v6.txt
with open(GDD_TXT, "r", encoding="utf-8") as f:
    gdd_text = f.read()

questions_list = []
# Parse Q001-Q100
for line in gdd_text.splitlines():
    m = re.match(r"^\|\s*(Q\d{3})(Chung|NC)([^|]+)\|\s*A:\s*([^|]+?)B:\s*([^|]+)\|\s*Đúng:\s*([^|]+?)Nhiễu:\s*([^|]+)\|\s*C:\s*([^|]+?)Đúng:\s*([^|]+?)Nhiễu:\s*([^|]+)\|", line)
    if m:
        qid, cat, topic, qa, qb, ans_ab, dist_ab, qc, ans_c, dist_c = [x.strip() for x in m.groups()]
        d_ab = [x.strip() for x in dist_ab.split("/")]
        d_c = [x.strip() for x in dist_c.split("/")]
        questions_list.append({"id": f"{qid}_A", "conceptId": qid, "category": cat, "topic": topic, "variant": "A", "prompt": qa, "correct": ans_ab, "distractors": d_ab, "explanation": f"Đáp án đúng là: {ans_ab} (Chủ đề: {topic}).", "reviewStatus": "PENDING_REVIEW"})
        questions_list.append({"id": f"{qid}_B", "conceptId": qid, "category": cat, "topic": topic, "variant": "B", "prompt": qb, "correct": ans_ab, "distractors": d_ab, "explanation": f"Trong tình huống {topic}, lựa chọn đúng là: {ans_ab}.", "reviewStatus": "PENDING_REVIEW"})
        questions_list.append({"id": f"{qid}_C", "conceptId": qid, "category": cat, "topic": topic, "variant": "C", "prompt": qc, "correct": ans_c, "distractors": d_c, "explanation": f"Nội dung này thuộc chủ đề {ans_c}.", "reviewStatus": "PENDING_REVIEW"})

# Parse Q101-Q112
for line in gdd_text.splitlines():
    m2 = re.match(r"^\|\s*(Q1(?:0[1-9]|1[0-2])):\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|", line)
    if m2:
        qid, prompt, ans, dist = [x.strip() for x in m2.groups()]
        questions_list.append({"id": f"{qid}_APP", "conceptId": qid, "category": "APP", "topic": "Vận dụng", "variant": "APP", "prompt": prompt, "correct": ans, "distractors": [x.strip() for x in dist.split("/")], "explanation": f"Giải thích vận dụng: {ans}", "reviewStatus": "PENDING_REVIEW"})

write_catalog("questions", {"version": "6.0.0", "totalCount": len(questions_list), "questions": questions_list})

# 8. Shop S01-S12, Achievements A01-A28, Endgame
shop = {
    "version": "6.0.0",
    "skus": [
        {"sku": "S01", "name": "Rương đồng", "desc": "10 mảnh thẻ", "costG": 1000, "costJ": 10, "limit": "1/DAY", "unlockStage": 3},
        {"sku": "S02", "name": "Rương bạc", "desc": "20 mảnh thẻ + 1 bình ST nhỏ", "costG": 1800, "costJ": 18, "limit": "1/WEEK", "unlockStage": 3},
        {"sku": "S03", "name": "Bình ST vừa (+30 ST)", "desc": "+30 Thể lực", "costG": 300, "costJ": 0, "limit": "1/WEEK", "unlockStage": 3},
        {"sku": "S04", "name": "Bình ST lớn (+50 ST)", "desc": "Chỉ nhận từ thành tựu", "costG": 0, "costJ": 0, "limit": "ACHIEVEMENT_ONLY", "unlockStage": 0},
        {"sku": "S05", "name": "Đổi 1 thẻ C13–24", "desc": "10 mảnh thẻ", "costG": 0, "costJ": 0, "costFragments": 10, "limit": "UNOWNED_UNLOCKED", "unlockStage": 3},
        {"sku": "S06", "name": "Khung avatar Gió", "desc": "Trang trí hồ sơ", "costG": 500, "costJ": 0, "limit": "ONCE", "unlockStage": 3},
        {"sku": "S07", "name": "Khung Chuyên cần", "desc": "Trang trí hồ sơ", "costG": 0, "costJ": 20, "limit": "ONCE", "unlockStage": 3},
        {"sku": "S11_STONE", "name": "Khung Đá", "desc": "Trang trí hồ sơ", "costG": 700, "costJ": 0, "limit": "ONCE", "unlockStage": 20},
        {"sku": "S11_FIRE", "name": "Khung Lửa", "desc": "Trang trí hồ sơ", "costG": 900, "costJ": 0, "limit": "ONCE", "unlockStage": 30},
        {"sku": "S12_WIND", "name": "Hiệu ứng thắng Gió", "desc": "Thẩm mỹ kết trận", "costG": 1200, "costJ": 0, "limit": "ONCE", "unlockStage": 10},
        {"sku": "S12_STONE", "name": "Hiệu ứng thắng Đá", "desc": "Thẩm mỹ kết trận", "costG": 1200, "costJ": 0, "limit": "ONCE", "unlockStage": 20},
        {"sku": "S12_FIRE", "name": "Hiệu ứng thắng Lửa", "desc": "Thẩm mỹ kết trận", "costG": 1200, "costJ": 0, "limit": "ONCE", "unlockStage": 30},
    ]
}
write_catalog("shop", shop)

ach_raw = [
    ("A01","10 buổi tập",100,0,None,"Chuyên cần I"),
    ("A02","30 buổi tập",300,0,None,"Chuyên cần II"),
    ("A03","60 buổi tập",500,0,None,"Chuyên cần III"),
    ("A04","10 phiên vận động PASS",100,0,None,None),
    ("A05","30 phiên vận động PASS",300,0,"ST_POTION_LARGE",None),
    ("A06","20 concept kiến thức đúng khác nhau",100,0,None,None),
    ("A07","40 concept đúng khác nhau",300,0,None,"Nhà thông thái"),
    ("A08","Thắng ải 10",200,0,None,"Phong hành"),
    ("A09","Thắng ải 20",400,0,None,"Thạch vệ"),
    ("A10","Thắng ải 30",600,0,None,"Hỏa tâm"),
    ("A11","Sở hữu 18 thẻ",0,10,None,None),
    ("A12","Sở hữu 30 thẻ",0,20,None,None),
    ("A13","Sở hữu 6 đồng hành",300,0,None,None),
    ("A14","Đột phá trang bị đầu tiên",100,0,None,None),
    ("A15","Thắng Boss event dễ lần đầu",200,0,None,None),
    ("A16","Thắng Boss event khó lần đầu",500,0,None,None),
    ("A17","60 concept kiến thức đúng",150,0,None,"Học giả"),
    ("A18","100 concept kiến thức đúng",300,0,None,"Võ học"),
    ("A19","Sử dụng 12 thẻ khác nhau trong các trận thắng",0,5,None,None),
    ("A20","Thắng 5 ải với H02 còn sống",100,0,None,"Hộ vệ"),
    ("A21","Thắng 5 ải không có đồng minh KO",100,0,None,None),
    ("A22","Sở hữu 4 món cùng bộ",100,0,None,None),
    ("A23","Thắng tháp tầng 5",0,5,None,None),
    ("A24","Hoàn thành 4 thử thách tuần khác nhau",200,0,None,"Kiên trì"),
    ("A25","Có đánh giá năng lực xác nhận đầu tiên",0,0,"FRAME_JOURNEY",None),
    ("A26","Có 2 phép đo cùng protocol cách >=7 ngày",0,0,None,"Tự rèn"),
    ("A27","Thắng 3 Boss tháng khác nhau",300,0,None,None),
    ("A28","Mở 9 đồng hành",0,0,None,"Đồng đội"),
]
write_catalog("achievements", {
    "version": "6.0.0",
    "achievements": [
        {"id": aid, "condition": cond, "rewardG": rg, "rewardFragments": rf, "rewardItem": item, "title": title, "iconPath": find_asset_path("achievements", aid)}
        for (aid, cond, rg, rf, item, title) in ach_raw
    ]
})

endgame = {
    "version": "6.0.0",
    "tower": {
        "unlockStage": 30,
        "stCost": 10,
        "maxRounds": 15,
        "floors": [
            {"floor": t, "hp": 3800 + 180*t, "atk": 200 + 8*t, "def": 75 + 3*t,
             "aiPattern": ["A","E","F","J","G","H","I","L","M","B3"][t-1],
             "rewardG": 60 + 10*t, "rewardFragments": 5 if t==5 else (10 if t==10 else 0)}
            for t in range(1, 11)
        ]
    },
    "weeklyChallenges": [
        {"id": "W1", "name": "Phòng thủ", "rule": "Shield của cả hai bên ×0,7", "suggestedStages": [6,12,18], "rewardG": 150, "rewardFragments": 3},
        {"id": "W2", "name": "Tiết kiệm", "rule": "NL=2 mỗi vòng, vẫn 3 thẻ random", "suggestedStages": [8,14,24], "rewardG": 150, "rewardFragments": 3},
        {"id": "W3", "name": "Đội hình", "rule": "Chỉ huy + tối đa 2 đồng hành", "suggestedStages": [5,15,25], "rewardG": 150, "rewardFragments": 3},
        {"id": "W4", "name": "Không tuyệt kỹ", "rule": "Deck không có thẻ 3 NL; vẫn đủ 12", "suggestedStages": [9,19,29], "rewardG": 150, "rewardFragments": 3},
    ]
}
write_catalog("endgame", endgame)
