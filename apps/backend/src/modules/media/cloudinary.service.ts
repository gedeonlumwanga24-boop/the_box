import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);
  readonly configured: boolean;

  constructor(config: ConfigService) {
    const cloudName = config.get<string>("CLOUDINARY_CLOUD_NAME");
    const apiKey = config.get<string>("CLOUDINARY_API_KEY");
    const apiSecret = config.get<string>("CLOUDINARY_API_SECRET");

    this.configured = Boolean(cloudName && apiKey && apiSecret);
    if (this.configured) {
      cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
    } else {
      this.logger.warn("Cloudinary non configuré (CLOUDINARY_* absents)");
    }
  }

  private ensureConfigured() {
    if (!this.configured) {
      throw new ServiceUnavailableException("Stockage Cloudinary non configuré");
    }
  }

  async upload(
    buffer: Buffer,
    options: { folder: string; resourceType: "image" | "video"; filename?: string },
  ): Promise<UploadApiResponse> {
    this.ensureConfigured();
    try {
      return await new Promise<UploadApiResponse>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: options.folder,
            resource_type: options.resourceType,
            public_id: options.filename,
            overwrite: false,
            unique_filename: true,
          },
          (error, result) => (error ? reject(error) : resolve(result!)),
        );
        stream.end(buffer);
      });
    } catch (error) {
      this.logger.error(
        `Échec upload Cloudinary (${options.folder}) : ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException("Service de stockage indisponible");
    }
  }

  async destroy(publicId: string, resourceType: "image" | "video" | "raw" = "image") {
    this.ensureConfigured();
    try {
      return await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    } catch (error) {
      this.logger.error(`Échec suppression Cloudinary ${publicId} : ${(error as Error).message}`);
      throw new ServiceUnavailableException("Service de stockage indisponible");
    }
  }

  isCloudinaryUrl(url: string): boolean {
    return /^https:\/\/res\.cloudinary\.com\//.test(url);
  }

  /** Extrait public_id + resource_type depuis une URL Cloudinary. */
  extractInfo(url: string): { publicId: string; resourceType: "image" | "video" | "raw" } | null {
    if (!this.isCloudinaryUrl(url)) return null;
    try {
      const resourceType = url.includes("/video/upload/")
        ? "video"
        : url.includes("/raw/upload/")
          ? "raw"
          : "image";
      const marker = `/${resourceType}/upload/`;
      const idx = url.indexOf(marker);
      if (idx === -1) return null;
      const segments = url.slice(idx + marker.length).split("/");
      // Format : [transformations?] v<version>/ <public_id segments...> .<ext>
      // On saute le segment version (v123...) ; le public_id = le reste sans extension
      const versionIdx = segments.findIndex((s) => /^v\d+$/.test(s));
      const idSegments = versionIdx === -1 ? segments : segments.slice(versionIdx + 1);
      if (idSegments.length === 0) return null;
      idSegments[idSegments.length - 1] = idSegments[idSegments.length - 1].replace(/\.[a-zA-Z0-9]+$/, "");
      const publicId = idSegments.join("/");
      return publicId ? { publicId, resourceType } : null;
    } catch {
      return null;
    }
  }
}
