import { AuthService } from './auth.service';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    loginStaff(body: {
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
    getProfile(req: any): Promise<{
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
