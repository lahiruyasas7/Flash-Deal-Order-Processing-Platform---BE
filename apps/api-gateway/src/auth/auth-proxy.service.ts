import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';

export interface AuthProxyRequest {
  path:
    | '/api/v1/auth/register'
    | '/api/v1/auth/login'
    | '/api/v1/auth/refresh'
    | '/api/v1/auth/logout';
  body: unknown;
  headers: {
    accept?: string;
    contentType?: string;
    cookie?: string;
    origin?: string;
  };
}

export interface AuthProxyResponse {
  status: number;
  body: Buffer;
  headers: {
    cacheControl?: string;
    contentType?: string;
    setCookie?: string[];
  };
}

const AUTH_UPSTREAM_TIMEOUT_MS = 5_000;

@Injectable()
export class AuthProxyService {
  private readonly logger = new Logger(AuthProxyService.name);

  constructor(private readonly http: HttpService) {}

  async forward(request: AuthProxyRequest): Promise<AuthProxyResponse> {
    const headers: NonNullable<AxiosRequestConfig['headers']> = {};
    if (request.headers.accept) {
      headers.Accept = request.headers.accept;
    }
    if (request.headers.contentType && request.body !== undefined) {
      headers['Content-Type'] = request.headers.contentType;
    }
    if (request.headers.cookie) {
      headers.Cookie = request.headers.cookie;
    }
    if (request.headers.origin) {
      headers.Origin = request.headers.origin;
    }

    let upstreamResponse: AxiosResponse<ArrayBuffer>;
    try {
      upstreamResponse = await this.http.axiosRef.request<ArrayBuffer>({
        method: 'POST',
        url: request.path,
        headers,
        data: request.body,
        timeout: AUTH_UPSTREAM_TIMEOUT_MS,
        maxRedirects: 0,
        maxBodyLength: 100_000,
        maxContentLength: 1_000_000,
        responseType: 'arraybuffer',
        validateStatus: () => true,
      });
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error;
      }

      const code = typeof error.code === 'string' ? error.code : undefined;

      this.logger.warn(
        `Order Service auth request failed for ${request.path} (${code ?? 'network error'}).`,
      );

      if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
        throw new GatewayTimeoutException('Authentication service timed out.');
      }

      throw new BadGatewayException('Authentication service is unavailable.');
    }

    return this.toProxyResponse(upstreamResponse);
  }

  private toProxyResponse(
    response: AxiosResponse<ArrayBuffer>,
  ): AuthProxyResponse {
    const setCookieHeader = response.headers['set-cookie'];
    const contentType = response.headers['content-type'];
    const cacheControl = response.headers['cache-control'];
    return {
      status: response.status,
      body: Buffer.from(response.data),
      headers: {
        contentType: typeof contentType === 'string' ? contentType : undefined,
        cacheControl:
          typeof cacheControl === 'string' ? cacheControl : undefined,
        setCookie:
          typeof setCookieHeader === 'string'
            ? [setCookieHeader]
            : setCookieHeader,
      },
    };
  }
}
