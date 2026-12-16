import {
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "crypto";

export type AccessTokenPayload = {
  sub: string;
  iss: string;
  aud: string;
  jti: string;
  iat: number;
  exp: number;
};

const b64url = (input: Buffer | string) =>
  Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const b64urlJson = (value: unknown) => b64url(JSON.stringify(value));

const parseTtl = (value: string | undefined, fallbackMs: number) => {
  if (!value) return fallbackMs;
  const m = value.trim().match(/^(\d+)([smhd]?)$/);
  if (!m) return fallbackMs;
  const n = Number(m[1]);
  const unit = m[2] || "s";
  const mult = unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : unit === "d" ? 86_400_000 : 1_000;
  return n * mult;
};

@Injectable()
export class JwtService {
  private readonly logger = new Logger(JwtService.name);
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;
  private readonly issuer: string;
  private readonly audience: string;
  private readonly ttlMs: number;

  constructor(config: ConfigService) {
    this.issuer = config.get<string>("JWT_ISSUER") ?? "thebox-api";
    this.audience = config.get<string>("JWT_AUDIENCE") ?? "thebox-client";
    this.ttlMs = parseTtl(config.get<string>("JWT_ACCESS_TTL"), 15 * 60_000);

    const privPem = config.get<string>("JWT_PRIVATE_KEY");
    const pubPem = config.get<string>("JWT_PUBLIC_KEY");

    if (privPem && pubPem) {
      const toPem = (v: string) =>
        Buffer.from(v.replace(/^"|"$/g, ""), "base64")
          .toString("utf8")
          .replace(/\\n/g, "\n");
      this.privateKey = createPrivateKey(toPem(privPem));
      this.publicKey = createPublicKey(toPem(pubPem));
    } else {
      // Clés éphémères (dev uniquement) — les sessions expirent au redémarrage
      this.logger.warn(
        "JWT_PRIVATE_KEY/JWT_PUBLIC_KEY absents : génération de clés éphémères (dev)",
      );
      const pair = generateKeyPairSync("ed25519");
      this.privateKey = pair.privateKey;
      this.publicKey = pair.publicKey;
    }
  }

  signAccessToken(userId: number): string {
    const now = Math.floor(Date.now() / 1000);
    const header = b64urlJson({ alg: "EdDSA", typ: "JWT" });
    const payload = b64urlJson({
      sub: String(userId),
      iss: this.issuer,
      aud: this.audience,
      jti: randomUUID(),
      iat: now,
      exp: now + Math.floor(this.ttlMs / 1000),
    } satisfies AccessTokenPayload);
    const data = `${header}.${payload}`;
    const signature = cryptoSign(null, Buffer.from(data), this.privateKey);
    return `${data}.${b64url(signature)}`;
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new UnauthorizedException("Token malformé");
    }
    const [header, payload, signature] = parts;

    let headerJson: { alg?: string };
    try {
      headerJson = JSON.parse(Buffer.from(header, "base64url").toString());
    } catch {
      throw new UnauthorizedException("Token malformé");
    }
    if (headerJson.alg !== "EdDSA") {
      throw new UnauthorizedException("Algorithme de signature invalide");
    }

    const data = `${header}.${payload}`;
    const sig = Buffer.from(signature, "base64url");
    const valid = cryptoVerify(
      null,
      Buffer.from(data),
      this.publicKey,
      sig,
    );
    if (!valid) {
      throw new UnauthorizedException("Signature invalide");
    }

    let claims: AccessTokenPayload;
    try {
      claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    } catch {
      throw new UnauthorizedException("Token malformé");
    }

    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== this.issuer || claims.aud !== this.audience) {
      throw new UnauthorizedException("Émetteur ou audience invalide");
    }
    if (!claims.sub || !claims.jti || !claims.exp) {
      throw new UnauthorizedException("Claims requis manquants");
    }
    if (claims.exp <= now) {
      throw new UnauthorizedException("Token expiré");
    }

    return claims;
  }
}

