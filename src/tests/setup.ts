// Runs before each test file: load local .env, then point everything at an isolated test database and test secrets.
import "dotenv/config";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/app_db_test";
process.env.JWT_SECRET = "test-jwt-secret-test-jwt-secret-1234567890";
process.env.FILE_ENCRYPTION_KEY = "test-file-key-test-file-key-1234567890";
process.env.STORAGE_DIR = "./storage-test";
process.env.DEMO_SEED_PASSWORD = "Demo@12345";
process.env.RATE_LIMIT_LOGIN_MAX = "100000";
process.env.RATE_LIMIT_REGISTER_MAX = "100000";
process.env.RATE_LIMIT_RESET_MAX = "100000";
process.env.RATE_LIMIT_UPLOAD_MAX = "100000";
process.env.RATE_LIMIT_PUBLIC_MAX = "100000";
process.env.RAZORPAY_KEY_ID = "rzp_test_unit";
process.env.RAZORPAY_KEY_SECRET = "unit-test-key-secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "unit-test-webhook-secret";
process.env.MAX_UPLOAD_MB = "5";
delete process.env.ALLOW_DEMO_LOGIN;
