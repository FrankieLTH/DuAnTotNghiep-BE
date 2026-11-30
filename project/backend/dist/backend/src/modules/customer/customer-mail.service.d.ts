import { ConfigService } from '@nestjs/config';
export declare class CustomerMailService {
    private config;
    private readonly logger;
    constructor(config: ConfigService);
    send(to: string, subject: string, text: string, html?: string): Promise<boolean>;
}
