import os
from dotenv import load_dotenv

load_dotenv()

mongo_uri = os.getenv("MONGO_URI") or os.getenv("MONGO_DB") or os.getenv("MONGODB_URI")

if not mongo_uri or not mongo_uri.strip():
    print("❌ ERROR: No MongoDB URI found in .env!")
    print("Please set MONGO_URI in your .env file, for example:")
    print("MONGO_URI=mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/saferide_ct?retryWrites=true&w=majority")
    exit(1)

try:
    from pymongo import MongoClient
    client = MongoClient(mongo_uri.strip(), serverSelectionTimeoutMS=5000)
    # The ping command is cheap and does not require auth.
    client.admin.command('ping')
    print("✅ SUCCESS: Successfully connected to MongoDB!")
    
    db_name = os.getenv("MONGO_DB_NAME", "saferide_ct")
    db = client[db_name]
    print(f"✅ Database selected: '{db_name}'")
    print(f"Collections: {db.list_collection_names()}")
except Exception as e:
    print(f"❌ Connection failed: {e}")
