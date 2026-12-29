export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { ServerClient } from "postmark";
import { orderStatusEmail } from "@/lib/email/order-emails";
import { serverEnv } from "@/lib/env.server";
import { reserveNotificationDelivery, finishNotificationDelivery } from "@/lib/notifications/delivery-ledger";
import { z } from "zod";
import { noStoreJson } from "@/lib/api/no-store";
import { requireAdmin } from "@/lib/auth/admin";
import { getErrorMessage } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getServiceSupabase } from "@/lib/supabase/service";

const statusSchema = z.object({
    notifyCustomer: z.boolean().default(false),
    status: z.enum(["pending", "paid", "in_production", "shipped", "delivered"]),
    trackingNumber: z.string().trim().max(120).optional().default(""),
    carrier: z.string().trim().max(80).optional().default(""),
});

function trackingUrlFor(carrier: string, trackingNumber: string) {
    const encoded = encodeURIComponent(trackingNumber);
    const normalized = carrier.toLowerCase();

    if (normalized.includes("australia post")) {
        return `https://auspost.com.au/mypost/track/#/details/${encoded}`;
    }

    if (normalized.includes("sendle")) {
        return `https://try.sendle.com/tracking?ref=${encoded}`;
    }

    return null;
}

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const auth = await requireAdmin(request);
        if (!auth.ok) return auth.response;

        const { id } = await params;
        const parsed = statusSchema.safeParse(await request.json().catch(() => ({})));

        if (!parsed.success) {
            return noStoreJson(
                { success: false, message: "Invalid status payload" },
                { status: 400 }
            );
        }

        const { status, trackingNumber, carrier } = parsed.data;

        if (status === "shipped" && (!trackingNumber || !carrier)) {
            return noStoreJson(
                {
                    success: false,
                    message:
                        "Tracking number and carrier are required for shipped orders.",
                },
                { status: 400 }
            );
        }

        const serviceSupabase = getServiceSupabase();
        const trackingUrl =
            trackingNumber && carrier ? trackingUrlFor(carrier, trackingNumber) : null;

        const { data, error } = await serviceSupabase.rpc("admin_update_order_status", {
            p_order_id: id,
            p_actor_user_id: auth.user.id,
            p_status: status,
            p_tracking_code: trackingNumber || null,
            p_tracking_carrier: carrier || null,
            p_tracking_url: trackingUrl,
        });

        if (error) {
            logger.error("Admin order status update failed", {
                order_id: id,
                status,
                actor_user_id: auth.user.id,
                error: error.message,
            });
            return noStoreJson(
                { success: false, message: "Could not update order status." },
                { status: 500 }
            );
        }

        let emailSent = false;
        let emailWarning: string | undefined;
        if (parsed.data.notifyCustomer && (status === "in_production" || status === "shipped")) {
            const key = "order:" + id + ":email:status:" + status;
            let reserved = false;
            try {
                const { data: order, error: lookupError } = await serviceSupabase.from("orders")
                    .select("email, order_number, first_name, order_items ( product_id, title, qty, size_label, color_label )").eq("id", id).single();
                const token = serverEnv.optionalPostmarkServerToken();
                const from = serverEnv.optionalPostmarkFrom();
                if (lookupError || !order?.email || !token || !from) {
                    throw new Error("Order email or Postmark configuration is missing.");
                }
                reserved = await reserveNotificationDelivery({
                    orderId: id, channel: "email", recipient: order.email,
                    idempotencyKey: key, provider: "postmark",
                });
                if (reserved) {
                    const tracking = status === "shipped" ? { carrier, number: trackingNumber, url: trackingUrl } : undefined;
                    await new ServerClient(token).sendEmail({
                        From: from, To: order.email, ReplyTo: serverEnv.postmarkSupportEmail(),
                        MessageStream: "outbound", Tag: "order-" + status,
                        ...orderStatusEmail(status, order.order_number ?? id, { siteUrl: serverEnv.siteUrl(), assetBaseUrl: serverEnv.emailAssetBaseUrl() }, tracking, serverEnv.postmarkSupportEmail(), order.first_name,
                            (order.order_items ?? []).filter((item) => item.product_id)),
                    });
                    await finishNotificationDelivery(key, "sent");
                    emailSent = true;
                }
            } catch (emailError) {
                if (reserved) await finishNotificationDelivery(key, "failed", emailError);
                logger.error("Order status email failed", { order_id: id, status, error: getErrorMessage(emailError) });
                emailWarning = "Status was saved, but the customer email could not be sent.";
            }
        }

        return noStoreJson({
            emailSent,
            emailWarning,
            success: true,
            order: data,
        });
    } catch (error) {
        logger.error("Unexpected admin order status update error", {
            error: getErrorMessage(error),
        });
        return noStoreJson(
            { success: false, message: "An unexpected error occurred" },
            { status: 500 }
        );
    }
}
