import { Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { Staff } from '../../entities/user.entity';
declare const JwtStrategy_base: new (...args: any[]) => Strategy;
export declare class JwtStrategy extends JwtStrategy_base {
    private readonly staffRepository;
    constructor(config: ConfigService, staffRepository: Repository<Staff>);
    validate(payload: any): Promise<{
        userId: number;
        staffId: number;
        email: string;
        roleId: number;
        apartmentId: number;
        isStaff: boolean;
    } | {
        userId: any;
        email: any;
        roleId: any;
        isStaff: boolean;
        staffId?: undefined;
        apartmentId?: undefined;
    }>;
}
export {};
