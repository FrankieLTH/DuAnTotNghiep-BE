import { RoomsModule } from '../rooms/rooms.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerBookingsService } from './customer-bookings.service';
import { CustomerController } from './customer.controller';
import { CustomerGuard } from './customer.guard';
import { CustomerManagementService } from './customer-management.service';
import { CustomerAccountService } from './customer-account.service';
import { CustomerMailService } from './customer-mail.service';
import { VoucherService } from './voucher.service';
// [VIVI-LOCKED] CustomerBookingsService được export thêm để AIModule (Vivi) sử dụng theo docs/VIVI-PLAN.md
@Module({ imports: [AuthModule, RoomsModule], providers: [CustomerAuthService, CustomerAccountService, CustomerMailService, CustomerBookingsService, CustomerManagementService, CustomerGuard, VoucherService], controllers: [CustomerController], exports: [CustomerMailService, CustomerGuard, CustomerAuthService, CustomerManagementService, CustomerBookingsService, VoucherService] })
export class CustomerModule {}
