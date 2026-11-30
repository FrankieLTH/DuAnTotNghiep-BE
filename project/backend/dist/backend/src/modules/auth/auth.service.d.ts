import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { User, Staff } from '../../entities/user.entity';
export declare class AuthService {
    private userRepository;
    private staffRepository;
    private jwtService;
    constructor(userRepository: Repository<User>, staffRepository: Repository<Staff>, jwtService: JwtService);
    loginStaff(data: {
        email: string;
        password: string;
    }): Promise<{
        access_token: string;
        user: {
            id: number;
            name: string;
            email: string;
            role: string;
            branchId: number;
            branchName: string;
        };
    }>;
    getProfile(userId: number): Promise<{
        id: number;
        full_name: string;
        email: string;
        phone: string;
        role_id: number;
        role_name: string;
        status: string;
        created_at: Date;
    }>;
}
