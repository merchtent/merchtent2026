"use server";

import { revalidatePath } from "next/cache";
import { requireAdminAction } from "@/lib/auth/admin";

function dollarsToCents(value: FormDataEntryValue | null) {
    const input = String(value ?? "").trim();
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(input)) return null;
    return Math.round(Number(input) * 100);
}

export async function recordSupplierTax(formData: FormData) {
    const { supabase } = await requireAdminAction();
    const orderId = String(formData.get("order_id") ?? "");
    const itemId = String(formData.get("order_item_id") ?? "");
    const reference = String(formData.get("supplier_tax_invoice_reference") ?? "").trim();
    const exGst = dollarsToCents(formData.get("supplier_cost_ex_gst"));
    const gst = dollarsToCents(formData.get("supplier_cost_gst"));

    const postage = dollarsToCents(formData.get("supplier_postage_ex_gst"));
    const postageGst = dollarsToCents(formData.get("supplier_postage_gst"));

    if (!orderId || !itemId || exGst === null || gst === null || postage === null || postageGst === null || !reference) {
        throw new Error("Supplier cost, GST and invoice reference are required.");
    }

    const { error } = await supabase
        .from("order_items")
        .update({
            supplier_cost_ex_gst_cents: exGst + postage,
            supplier_cost_gst_cents: gst + postageGst,
            supplier_cost_inc_gst_cents: exGst + gst + postage + postageGst,
            supplier_postage_ex_gst_cents: postage,
            supplier_postage_gst_cents: postageGst,
            supplier_tax_invoice_reference: reference,
            supplier_tax_recorded_at: new Date().toISOString(),
        })
        .eq("id", itemId)
        .eq("order_id", orderId);

    if (error) throw new Error(`Could not record supplier GST: ${error.message}`);
    revalidatePath(`/admin/orders/${orderId}`);
}

export async function recordStripeFee(formData: FormData) {
    const { supabase } = await requireAdminAction();
    const orderId = String(formData.get("order_id") ?? "");
    const cents = dollarsToCents(formData.get("stripe_fee"));
    if (!orderId || cents === null) throw new Error("Enter the actual Stripe fee.");

    const { error } = await supabase.from("orders")
        .update({ stripe_fee_cents: cents })
        .eq("id", orderId);
    if (error) throw new Error(`Could not record Stripe fee: ${error.message}`);
    revalidatePath(`/admin/orders/${orderId}`);
}
