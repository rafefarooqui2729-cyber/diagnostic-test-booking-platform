# Oracle Cloud Always Free – staging deployment runbook

Approved option: **$0 Always Free Ampere A1 (ARM64) VM**.

> Status: **not deployed**. This agent has no Oracle Cloud account, OCI CLI credentials, or SSH access to a VM, and Docker Desktop's daemon is not running in the local environment. Once you create/provide the OCI VM and SSH access, follow the steps below (or give me the SSH details to run them).

## 1. Free-tier limits (verify in your tenancy)

- **Compute:** Ampere A1 (`VM.Standard.A1.Flex`), up to 4 OCPUs / 24 GB RAM total across ARM instances (first 3,000 OCPU-hours and 18,000 GB-hours per month are free).
- **Storage:** 200 GB total block/boot volume in the home region (boot volume minimum is 47 GB; only one ~47 GB VM is needed here).
- **Network:** outbound internet plus ports 22, 80, 443 inbound; 10 TB/month free outbound traffic on Always Free.
- ARM capacity can be temporarily unavailable (`Out of host capacity`) in popular regions; try a different availability domain or region, or retry later.

## 2. Provision the VM in OCI Console

1. **Compute → Instances → Create instance**
   - Name: `carepoint-staging`
   - Image: **Ubuntu 24.04 LTS (aarch64)** (or Oracle Linux 9 aarch64)
   - Shape: `VM.Standard.A1.Flex`, **1 OCPU / 6 GB RAM** (enough for app + PostgreSQL + Caddy; bump to 2 OCPU / 12 GB if needed)
   - Boot volume: 50 GB (counts toward the 200 GB free block volume allowance)
   - Add your **SSH public key**; disable password authentication.
2. **Networking:** create/attach a VCN with an Internet Gateway, subnet, and Security List allowing inbound TCP **22** (restrict to your IP), **80**, **443**, and all outbound. Also configure Ubuntu `ufw` to allow `OpenSSH`, `80`, `443`.
3. Note the instance's **public IP**, point DNS `A` record `demo.your-domain.example` at it.

The Dockerfile base images (`node:22-slim`, `postgres:17-alpine`, `caddy:2-alpine`) are multi-arch and support `linux/arm64`; Docker builds natively on the ARM VM (no emulation needed).

## 3. Install Docker Engine on the ARM VM

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo usermod -aG docker $USER   # log out/in to apply
```

## 4. Deploy the stack

```bash
sudo mkdir -p /opt/carepoint && sudo chown $USER:$USER /opt/carepoint
cd /opt/carepoint
git clone <your-repo-url> .        # or upload/copy this project directory

cp deploy/staging.env.example .env
# Edit .env: SITE_ADDRESS and APP_URL = https://demo.your-domain.example,
# URL-safe POSTGRES_PASSWORD, matching DATABASE_URL (host "db"),
# independent JWT_SECRET and FILE_ENCRYPTION_KEY (node -e "console.log(require('crypto').randomBytes(32).toString('hex'))").
# Back up FILE_ENCRYPTION_KEY NOW in a password manager.

docker compose up -d --build
docker compose ps                  # db, app, caddy healthy
docker compose logs -f app         # "[migrate] applied 0000_acoustic_sage"
```

Caddy obtains/renews the Let's Encrypt certificate automatically. `COOKIE_SECURE=true`, `NODE_ENV=production`, `ALLOW_DEMO_SEED=false`, `DEV_EMAIL_PREVIEW=false` are enforced by `docker-compose.yml`; `RAZORPAY_*` remain blank.

## 5. Create the first super admin (no demo accounts)

```bash
docker compose exec -T \
  -e ADMIN_NAME="Staging Owner" \
  -e ADMIN_EMAIL="owner@your-domain.example" \
  -e ADMIN_PASSWORD="<your-strong-unique-password>" \
  app node -e '
    const {Pool}=require("pg"); const bcrypt=require("bcryptjs");
    (async()=>{const p=new Pool({connectionString:process.env.DATABASE_URL});
      await p.query("insert into users (name,email,password_hash,role,email_verified,status,is_demo) values ($1,$2,$3,$4,true,$5,false)",
        [process.env.ADMIN_NAME,process.env.ADMIN_EMAIL,await bcrypt.hash(process.env.ADMIN_PASSWORD,12),"super_admin","active"]);
      await p.end(); console.log("super admin created");})();'
```

Then sign in at `https://demo.your-domain.example/login` and configure lab settings, service areas, slots and staff accounts in the UI.

## 6. Verify live end-to-end

```bash
BASE_URL=https://demo.your-domain.example \
ADMIN_EMAIL=owner@your-domain.example ADMIN_PASSWORD=... \
STAFF_EMAIL=... STAFF_PASSWORD=... \
node deploy/verify-staging.mjs
```

Then test persistence across restart:

```bash
docker compose restart app
VERIFY_ORDER_REF=<printed-reference> VERIFY_PATIENT_EMAIL=<printed-qa-email> VERIFY_PATIENT_PASSWORD=<its-password> \
BASE_URL=https://demo.your-domain.example node deploy/verify-staging.mjs
```

## 7. Backups and updates

- Follow `docs/BACKUP_RESTORE.md` (dump `pg_data`, archive `app_storage`, keep `FILE_ENCRYPTION_KEY` off-site, run a restore drill).
- Updates: `git pull && docker compose up -d --build` (migrations apply automatically on startup).
- Monitor: `docker compose logs -f app caddy`, `curl -fsS https://demo.your-domain.example/api/health`, disk usage.

## Remaining limitations on this hosting

Single VM (in-memory rate limiting, no HA), no SMTP or Razorpay configured, and off-site backup automation must be set up by the operator. Suitable for staging/portfolio demonstration, not regulated production patient data.
