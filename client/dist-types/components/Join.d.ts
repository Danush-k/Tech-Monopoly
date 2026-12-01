export declare function Join({ onSignIn, error, }: {
    onSignIn: (payload: {
        role: string;
        roomId?: string;
        teamId?: string;
        secret: string;
    }) => Promise<boolean>;
    error: string | null;
}): JSX.Element;
//# sourceMappingURL=Join.d.ts.map