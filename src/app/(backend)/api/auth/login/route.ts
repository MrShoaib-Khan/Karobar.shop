
import { NextRequest, NextResponse } from "next/server";

import { loginSchema } from "@/validators/auth";
import { loginUser } from "@/services/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Validate request body
    const validation = loginSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed",
          errors: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    // Login user
    const result = await loginUser(validation.data);

    // Create response
    const response = NextResponse.json(
      {
        success: true,
        message: "Login successful",
        data: {
          user: result.user,
        },
      },
      { status: 200 }
    );

    // Secure authentication cookie
    response.cookies.set({
      name: "auth_token",
      value: result.token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    return response;

  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Something went wrong";

    if (message === "INVALID_CREDENTIALS") {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid email/phone or password",
        },
        { status: 401 }
      );
    }

    console.error("Login error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
