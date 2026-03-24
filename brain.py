#!/usr/bin/env python3
"""
╔═══════════════════════════════════════════════════════════╗
║   THIRD ROCK ADVENTURES                                    ║
║   validate.py — Data validation, seeding & analytics      ║
║                                                            ║
║   Usage:                                                   ║
║     python validate.py seed       # Seed the database     ║
║     python validate.py validate   # Validate trip data    ║
║     python validate.py analytics  # Print booking stats   ║
╚═══════════════════════════════════════════════════════════╝
"""

import sys
import os
import json
from datetime import datetime, timedelta
from typing import Optional, List
from dotenv import load_dotenv

# ── Pydantic for data validation ──
try:
    from pydantic import BaseModel, EmailStr, Field, validator
    from pydantic import ValidationError
except ImportError:
    print("Installing pydantic... run: pip install pydantic[email] pymongo python-dotenv pandas")
    sys.exit(1)

# ── MongoDB ──
try:
    from pymongo import MongoClient, TEXT
    from bson import ObjectId
except ImportError:
    print("Run: pip install pymongo")
    sys.exit(1)

load_dotenv()

# ─────────────────────────────────────────────────────────────
#  CONFIG
# ─────────────────────────────────────────────────────────────
MONGO_URI = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017/third-rock")
DESTINATIONS = [
    "Nepal", "Bhutan", "Tibet", "India",
    "Nepal & Bhutan", "Nepal, Tibet & Bhutan",
    "India & Bhutan", "Nepal & India",
]
ACTIVITIES = [
    "Trekking & Hiking", "Peak Climbing", "Mountaineering",
    "Culture & City Tour", "Festival Tour", "Heli Tour & Charter",
    "Bike & Motorbike", "Spiritual Journey", "Photography Tour",
    "Jungle Safari", "Yoga & Wellness", "Village Homestay",
]
DIFFICULTIES = ["Easy", "Moderate", "Challenging", "Extreme"]


# ─────────────────────────────────────────────────────────────
#  PYDANTIC SCHEMAS (validation models)
# ─────────────────────────────────────────────────────────────

class TripModel(BaseModel):
    slug:        str = Field(..., min_length=3, max_length=120)
    title:       str = Field(..., min_length=5, max_length=200)
    destination: str
    activity:    str
    duration:    int = Field(..., ge=1, le=60)
    price:       float = Field(..., ge=0)
    summary:     Optional[str] = Field(None, max_length=300)
    description: Optional[str] = None
    difficulty:  str = "Moderate"
    badge:       Optional[str] = ""
    maxGroup:    int = Field(12, ge=1, le=100)
    featured:    bool = False
    image:       Optional[str] = ""

    @validator("destination")
    def dest_must_be_valid(cls, v):
        if v not in DESTINATIONS:
            raise ValueError(f"Destination '{v}' not in allowed list: {DESTINATIONS}")
        return v

    @validator("activity")
    def activity_must_be_valid(cls, v):
        if v not in ACTIVITIES:
            raise ValueError(f"Activity '{v}' not in allowed list: {ACTIVITIES}")
        return v

    @validator("difficulty")
    def difficulty_must_be_valid(cls, v):
        if v not in DIFFICULTIES:
            raise ValueError(f"Difficulty '{v}' not in {DIFFICULTIES}")
        return v

    @validator("slug")
    def slug_format(cls, v):
        import re
        if not re.match(r"^[a-z0-9-]+$", v):
            raise ValueError("Slug must be lowercase letters, numbers and hyphens only.")
        return v


class EnquiryModel(BaseModel):
    name:        str = Field(..., min_length=2, max_length=100)
    email:       EmailStr
    phone:       Optional[str] = None
    destination: Optional[str] = None
    message:     str = Field(..., min_length=10, max_length=2000)
    groupSize:   Optional[int] = Field(None, ge=1, le=100)

    @validator("phone", pre=True, always=True)
    def phone_format(cls, v):
        if v is None:
            return v
        digits = "".join(c for c in v if c.isdigit())
        if len(digits) < 7:
            raise ValueError("Phone number too short.")
        return v


class UserModel(BaseModel):
    name:    str = Field(..., min_length=2, max_length=100)
    email:   EmailStr
    country: Optional[str] = None


# ─────────────────────────────────────────────────────────────
#  DB CONNECTION
# ─────────────────────────────────────────────────────────────
def get_db():
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
    client.admin.command("ping")      # raises if can't connect
    db = client["third-rock"]
    return db, client


# ─────────────────────────────────────────────────────────────
#  SEED DATA
# ─────────────────────────────────────────────────────────────
SEED_TRIPS = [
    {
        "slug":        "everest-base-camp-trek",
        "title":       "Everest Base Camp Trek",
        "destination": "Nepal",
        "activity":    "Trekking & Hiking",
        "duration":    14,
        "price":       1450,
        "difficulty":  "Challenging",
        "badge":       "Best Seller",
        "maxGroup":    12,
        "featured":    True,
        "rating":      4.9,
        "reviewCount": 312,
        "summary":     "Trek to the foot of the world's highest mountain through Sherpa villages, rhododendron forests and glacial moraines.",
        "image":       "https://images.unsplash.com/photo-1469521669194-babb45599def?w=600&q=80",
        "itinerary": [
            {"day": 1, "title": "Arrive Kathmandu (1,400m)", "description": "Transfer to hotel. Welcome dinner and trek briefing."},
            {"day": 2, "title": "Fly to Lukla — Trek to Phakding (2,610m)", "description": "35-minute mountain flight to Lukla (2,860m). Trek down to Phakding."},
            {"day": 3, "title": "Phakding to Namche Bazaar (3,440m)", "description": "Cross Hillary Suspension Bridge. Steep 600m ascent to Namche."},
            {"day": 4, "title": "Namche Acclimatisation", "description": "Day hike to Everest View Hotel at 3,962m. Return to Namche."},
            {"day": 5, "title": "Namche to Tengboche (3,867m)", "description": "Trek via Kyangjuma. Visit Tengboche Monastery."},
        ],
    },
    {
        "slug":        "annapurna-circuit",
        "title":       "Annapurna Circuit Trek",
        "destination": "Nepal",
        "activity":    "Trekking & Hiking",
        "duration":    18,
        "price":       1680,
        "difficulty":  "Challenging",
        "badge":       "",
        "maxGroup":    10,
        "featured":    True,
        "rating":      4.9,
        "reviewCount": 241,
        "summary":     "Cross Thorong La at 5,416m through breathtaking landscape diversity — subtropical valleys to Tibetan plateau.",
        "image":       "https://images.unsplash.com/photo-1503220317375-aaad61436b1b?w=600&q=80",
    },
    {
        "slug":        "bhutan-cultural-highlights",
        "title":       "Bhutan Cultural Highlights",
        "destination": "Bhutan",
        "activity":    "Culture & City Tour",
        "duration":    8,
        "price":       2200,
        "difficulty":  "Easy",
        "badge":       "New",
        "maxGroup":    8,
        "featured":    True,
        "rating":      5.0,
        "reviewCount": 89,
        "summary":     "Tiger's Nest at sunrise, Punakha Dzong, Dochula Pass. The happiest kingdom on Earth.",
        "image":       "https://images.unsplash.com/photo-1585938389612-a552a28d6914?w=600&q=80",
    },
    {
        "slug":        "manaslu-circuit-trek",
        "title":       "Manaslu Circuit Trek",
        "destination": "Nepal",
        "activity":    "Trekking & Hiking",
        "duration":    16,
        "price":       1850,
        "difficulty":  "Challenging",
        "badge":       "",
        "maxGroup":    10,
        "featured":    False,
        "rating":      4.9,
        "reviewCount": 156,
        "summary":     "Nepal's best-kept secret — a remote circuit around the 8th highest mountain, through the sacred Tsum Valley.",
        "image":       "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?w=600&q=80",
    },
    {
        "slug":        "langtang-valley-trek",
        "title":       "Langtang Valley Trek",
        "destination": "Nepal",
        "activity":    "Trekking & Hiking",
        "duration":    10,
        "price":       980,
        "difficulty":  "Moderate",
        "badge":       "",
        "maxGroup":    12,
        "featured":    False,
        "rating":      4.9,
        "reviewCount": 198,
        "summary":     "The valley of glaciers — just two days from Kathmandu. Red pandas, yak pastures, warm Tamang hospitality.",
        "image":       "https://images.unsplash.com/photo-1566375638485-2e98d3dfea82?w=600&q=80",
    },
    {
        "slug":        "lhasa-cultural-immersion",
        "title":       "Lhasa Cultural Immersion",
        "destination": "Tibet",
        "activity":    "Culture & City Tour",
        "duration":    7,
        "price":       1950,
        "difficulty":  "Easy",
        "badge":       "",
        "maxGroup":    10,
        "featured":    False,
        "rating":      4.8,
        "reviewCount": 74,
        "summary":     "Potala Palace, Jokhang Temple, the Barkhor market — a profound encounter with Tibetan civilisation.",
        "image":       "https://images.unsplash.com/photo-1518398046578-8cca57782e17?w=600&q=80",
    },
    {
        "slug":        "india-golden-triangle",
        "title":       "India Golden Triangle",
        "destination": "India",
        "activity":    "Culture & City Tour",
        "duration":    7,
        "price":       1200,
        "difficulty":  "Easy",
        "badge":       "",
        "maxGroup":    14,
        "featured":    False,
        "rating":      4.8,
        "reviewCount": 74,
        "summary":     "Delhi, Agra and Jaipur — the iconic triangle of Mughal grandeur and Rajput heritage.",
        "image":       "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?w=600&q=80",
    },
    {
        "slug":        "island-peak-climbing",
        "title":       "Island Peak Climbing (Imja Tse)",
        "destination": "Nepal",
        "activity":    "Peak Climbing",
        "duration":    18,
        "price":       2800,
        "difficulty":  "Extreme",
        "badge":       "Expert Level",
        "maxGroup":    6,
        "featured":    True,
        "rating":      4.8,
        "reviewCount": 48,
        "summary":     "Summit Island Peak at 6,189m with IFMGA guides. Combines EBC trek with technical peak climbing.",
        "image":       "https://images.unsplash.com/photo-1469521669194-babb45599def?w=600&q=80",
    },
    {
        "slug":        "upper-mustang-trek",
        "title":       "Upper Mustang Hidden Kingdom Trek",
        "destination": "Nepal",
        "activity":    "Trekking & Hiking",
        "duration":    14,
        "price":       2200,
        "difficulty":  "Moderate",
        "badge":       "",
        "maxGroup":    10,
        "featured":    True,
        "rating":      4.9,
        "reviewCount": 62,
        "summary":     "Trek through the forbidden kingdom of Lo Manthang — ancient cave monasteries, Tibetan-influenced culture, stark desert landscapes.",
        "image":       "https://images.unsplash.com/photo-1503220317375-aaad61436b1b?w=600&q=80",
    },
    {
        "slug":        "nepal-bhutan-combo",
        "title":       "Nepal & Bhutan Dual Kingdom Journey",
        "destination": "Nepal & Bhutan",
        "activity":    "Culture & City Tour",
        "duration":    15,
        "price":       3600,
        "difficulty":  "Easy",
        "badge":       "",
        "maxGroup":    8,
        "featured":    False,
        "rating":      4.9,
        "reviewCount": 33,
        "summary":     "Combine Nepal's Kathmandu Valley UNESCO heritage with Bhutan's pristine Tiger's Nest for the ultimate Himalayan cultural journey.",
        "image":       "https://images.unsplash.com/photo-1585938389612-a552a28d6914?w=600&q=80",
    },
]


def seed_database():
    """Seed MongoDB with trip data."""
    print("\n🌱  Seeding database...")
    try:
        db, client = get_db()
        trips_col = db["trips"]

        inserted = 0
        updated  = 0
        errors   = 0

        for raw in SEED_TRIPS:
            # Validate first
            try:
                validated = TripModel(**raw).dict()
            except ValidationError as e:
                print(f"  ❌  Validation failed for '{raw.get('slug')}': {e}")
                errors += 1
                continue

            # Merge extra fields not in TripModel (rating, reviewCount, itinerary)
            doc = {**raw, **validated}
            doc["active"]    = True
            doc["createdAt"] = datetime.utcnow()
            doc["updatedAt"] = datetime.utcnow()

            result = trips_col.update_one(
                {"slug": doc["slug"]},
                {"$set": doc},
                upsert=True,
            )
            if result.upserted_id:
                inserted += 1
                print(f"  ✅  Inserted: {doc['title']}")
            else:
                updated += 1
                print(f"  🔄  Updated:  {doc['title']}")

        # Create text index for search
        trips_col.create_index([("title", TEXT), ("summary", TEXT), ("description", TEXT)])
        print(f"\n  📊  Done: {inserted} inserted, {updated} updated, {errors} errors")

        client.close()
    except Exception as e:
        print(f"\n  ❌  Database error: {e}")
        print("  Make sure MongoDB is running and MONGO_URI is correct.")
        sys.exit(1)


# ─────────────────────────────────────────────────────────────
#  VALIDATE — Check existing DB trips against schema
# ─────────────────────────────────────────────────────────────
def validate_trips():
    """Validate all trips in the database against Pydantic schema."""
    print("\n🔍  Validating database trips...")
    try:
        db, client = get_db()
        trips = list(db["trips"].find({}, {"_id": 0, "__v": 0}))
        print(f"  Found {len(trips)} trips\n")

        ok = errors = 0
        for t in trips:
            try:
                TripModel(**t)
                ok += 1
                print(f"  ✅  {t['title']}")
            except ValidationError as e:
                errors += 1
                print(f"  ❌  {t.get('title', '?')} — {e.error_count()} error(s)")
                for err in e.errors():
                    print(f"       {err['loc'][0]}: {err['msg']}")

        print(f"\n  📊  {ok} valid, {errors} invalid")
        client.close()
    except Exception as e:
        print(f"  ❌  {e}")
        sys.exit(1)


# ─────────────────────────────────────────────────────────────
#  ANALYTICS — Print booking + enquiry stats
# ─────────────────────────────────────────────────────────────
def analytics():
    """Print key analytics from the database."""
    try:
        import pandas as pd
    except ImportError:
        print("Install pandas: pip install pandas")
        sys.exit(1)

    print("\n📊  Third Rock Adventures — Analytics Report")
    print("=" * 55)

    try:
        db, client = get_db()

        # ── Trips ──────────────────────────────────────────────
        trips = list(db["trips"].find({}, {"title": 1, "destination": 1, "price": 1, "rating": 1, "reviewCount": 1, "featured": 1}))
        if trips:
            df_trips = pd.DataFrame(trips)
            df_trips.drop(columns=["_id"], inplace=True, errors="ignore")
            print("\n📍  Trips by Destination:")
            print(df_trips["destination"].value_counts().to_string())
            print(f"\n💰  Price Range: USD {df_trips['price'].min():,.0f} – USD {df_trips['price'].max():,.0f}")
            print(f"    Average price: USD {df_trips['price'].mean():,.0f}")
            print(f"    Top rated: {df_trips.loc[df_trips['rating'].idxmax(), 'title']} ({df_trips['rating'].max()}⭐)")

        # ── Bookings ────────────────────────────────────────────
        bookings = list(db["bookings"].find({}, {"status": 1, "totalPrice": 1, "groupSize": 1, "createdAt": 1}))
        if bookings:
            df_b = pd.DataFrame(bookings)
            df_b.drop(columns=["_id"], inplace=True, errors="ignore")
            print(f"\n🏔  Bookings Total: {len(df_b)}")
            print("    Status breakdown:")
            print(df_b["status"].value_counts().to_string())
            if "totalPrice" in df_b.columns:
                revenue = df_b[df_b["status"] == "confirmed"]["totalPrice"].sum()
                print(f"    Confirmed revenue: USD {revenue:,.0f}")
        else:
            print("\n🏔  No bookings yet.")

        # ── Enquiries ───────────────────────────────────────────
        enquiries = list(db["enquiries"].find({}, {"status": 1, "destination": 1, "createdAt": 1}))
        if enquiries:
            df_e = pd.DataFrame(enquiries)
            df_e.drop(columns=["_id"], inplace=True, errors="ignore")
            print(f"\n📧  Enquiries Total: {len(df_e)}")
            print("    Status:")
            print(df_e["status"].value_counts().to_string())
            if "destination" in df_e.columns:
                print("    Top destinations of interest:")
                print(df_e["destination"].dropna().value_counts().head(5).to_string())
        else:
            print("\n📧  No enquiries yet.")

        # ── Reviews ─────────────────────────────────────────────
        reviews = list(db["reviews"].find({}, {"rating": 1, "approved": 1}))
        if reviews:
            df_r = pd.DataFrame(reviews)
            df_r.drop(columns=["_id"], inplace=True, errors="ignore")
            avg = df_r["rating"].mean()
            print(f"\n⭐  Reviews Total: {len(df_r)}")
            print(f"    Average rating: {avg:.2f}")
            print(f"    Approved: {df_r['approved'].sum()} / {len(df_r)}")
        else:
            print("\n⭐  No reviews yet.")

        print("\n" + "=" * 55)
        client.close()

    except Exception as e:
        print(f"  ❌  {e}")
        sys.exit(1)


# ─────────────────────────────────────────────────────────────
#  EXPORT TRIPS TO JSON  (for CMS or migration)
# ─────────────────────────────────────────────────────────────
def export_trips():
    """Export all trips to trips_export.json."""
    try:
        db, client = get_db()
        trips = list(db["trips"].find({}, {"_id": 0, "__v": 0}))
        for t in trips:
            for k, v in t.items():
                if isinstance(v, datetime):
                    t[k] = v.isoformat()
        with open("trips_export.json", "w") as f:
            json.dump(trips, f, indent=2, default=str)
        print(f"✅  Exported {len(trips)} trips to trips_export.json")
        client.close()
    except Exception as e:
        print(f"❌  {e}")


# ─────────────────────────────────────────────────────────────
#  CLI
# ─────────────────────────────────────────────────────────────
COMMANDS = {
    "seed":      seed_database,
    "validate":  validate_trips,
    "analytics": analytics,
    "export":    export_trips,
}

def print_help():
    print("\nUsage: python validate.py <command>\n")
    print("Commands:")
    for cmd, fn in COMMANDS.items():
        print(f"  {cmd:<12} {fn.__doc__}")
    print()

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else None
    if cmd in COMMANDS:
        COMMANDS[cmd]()
    else:
        print_help()
        if cmd and cmd not in COMMANDS:
            print(f"Unknown command: {cmd}")
        sys.exit(0 if not cmd else 1)