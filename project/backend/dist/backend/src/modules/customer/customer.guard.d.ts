import { CanActivate, ExecutionContext } from '@nestjs/common';
import { CustomerAuthService } from './customer-auth.service';
export declare class CustomerGuard implements CanActivate {
    private auth;
    constructor(auth: CustomerAuthService);
    canActivate(context: ExecutionContext): Promise<boolean>;
}
