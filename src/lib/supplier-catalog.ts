import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";
import type { CatalogProduct, CatalogProductColor, CatalogProviderOption } from "@/lib/product-catalog";
import { publicCatalogProductKey } from "@/lib/catalog/public-product-key";
import { resolvedCatalogColorHex } from "@/lib/catalog/color-swatch";
import { parseCatalogProductInfo } from "@/lib/products/catalog-product-info";
import { retailCentsForTaxSettings, type PublicTaxSettings } from "@/lib/tax";
import type { PosterFormat } from "@/lib/products/poster-formats";

type SupplierCatalogProductRow = {
    id: string;
    supplier: "printify" | "printful" | "local";
    supplier_product_id: string;
    supplier_product_name: string;
    supplier_brand: string | null;
    supplier_model: string | null;
    supplier_provider_id: string | null;
    supplier_provider_name: string | null;
    supplier_product_url: string | null;
    merch_tent_name: string;
    category: CatalogProduct["category"];
    garment_kind: CatalogProduct["garmentKind"];
    default_price_cents: number;
    currency: string;
    cost_tax_mode: string;
    cost_tax_rate_bps: number | null;
    automation_mode: CatalogProduct["supplier"]["automationMode"];
    print_areas: CatalogProduct["printAreas"];
    colors: CatalogProductColor[];
    sizes: string[];
    production_data: {
        method?: string;
        placements?: string[];
        notes?: string[];
        printify_blueprint_id?: number;
        printify_print_provider_id?: number | null;
        printify_variant_ids?: number[];
        provider_location?: {
            country?: string | null;
            region?: string | null;
            city?: string | null;
        };
        customer_info?: unknown;
        variant_print_areas?: Record<string, { width?: number; height?: number; orientation?: string }>;
    };
    pricing?: {
        artist_profit_cents: number;
        platform_profit_cents: number;
        included_print_sides: number;
        additional_print_side_cents: number;
        additional_print_side_retail_cents: number | null;
    };
    supplier_catalog_variants?: Array<{
        supplier_variant_id: string;
        size_label: string | null;
        color_label: string | null;
        cost_cents: number | null;
        is_enabled: boolean | null;
    }>;
};

function posterFormatsForRow(row: SupplierCatalogProductRow): PosterFormat[] | undefined {
    if (row.garment_kind !== "poster") return undefined;
    const printAreas = row.production_data.variant_print_areas ?? {};
    const grouped = new Map<string, PosterFormat>();

    for (const variant of row.supplier_catalog_variants?.filter((item) => item.is_enabled !== false) ?? []) {
        const variantId = Number(variant.supplier_variant_id);
        const dimensions = printAreas[variant.supplier_variant_id];
        if (!variant.size_label || !Number.isInteger(variantId) || !dimensions?.width || !dimensions.height) continue;
        const key = `${dimensions.width}x${dimensions.height}`;
        const existing = grouped.get(key);
        if (existing) {
            existing.variantIds.push(variantId);
        } else {
            grouped.set(key, {
                key,
                label: variant.size_label,
                width: dimensions.width,
                height: dimensions.height,
                variantIds: [variantId],
            });
        }
    }

    return Array.from(grouped.values()).sort((a, b) => row.sizes.indexOf(a.label) - row.sizes.indexOf(b.label));
}

type SupplierCatalogProductPricingRow = {
    supplier: string;
    supplier_product_id: string;
    default_price_cents: number;
    artist_profit_cents: number;
    platform_profit_cents: number;
    included_print_sides: number;
    additional_print_side_cents: number;
    additional_print_side_retail_cents: number | null;
};

const AS_COLOUR_5039_PRINT_AREAS: CatalogProduct["printAreas"] = {
    front: {
        x: 296 / 900,
        y: 387 / 1200,
        width: 308 / 900,
        height: (308 * 3508 / 3071) / 1200,
        units: "ratio",
        supplierPlacement: "front",
    },
    back: {
        x: 296 / 900,
        y: 338 / 1200,
        width: 308 / 900,
        height: (308 * 3508 / 3071) / 1200,
        units: "ratio",
        supplierPlacement: "back",
    },
};

function designerPrintAreas(row: SupplierCatalogProductRow) {
    if (row.supplier === "printify" && row.supplier_product_id === "995") {
        return AS_COLOUR_5039_PRINT_AREAS;
    }

    return row.print_areas;
}

function catalogRowToProviderOption(row: SupplierCatalogProductRow): CatalogProviderOption {
    const enabledVariants = row.supplier_catalog_variants?.filter((variant) => variant.is_enabled !== false) ?? [];
    const costs = enabledVariants
        .map((variant) => variant.cost_cents)
        .filter((cost): cost is number => Number.isFinite(cost));

    return {
        key: row.id,
        supplier: row.supplier,
        supplierProductId: row.supplier_product_id,
        supplierProviderId: row.supplier_provider_id,
        supplierProviderName: row.supplier_provider_name,
        location: row.production_data.provider_location,
        variantIds: enabledVariants
            .map((variant) => Number(variant.supplier_variant_id))
            .filter((variantId) => Number.isInteger(variantId) && variantId > 0),
        minCostCents: costs.length ? Math.min(...costs) : null,
        maxCostCents: costs.length ? Math.max(...costs) : null,
        colors: uniqueSorted(enabledVariants.map((variant) => variant.color_label)),
        sizes: uniqueSorted(enabledVariants.map((variant) => variant.size_label)),
    };
}

export function catalogRowToDesignerProduct(
    row: SupplierCatalogProductRow,
    providerOptions: CatalogProviderOption[] = [catalogRowToProviderOption(row)],
    taxSettings: PublicTaxSettings | null = null
): CatalogProduct {
    const supplierBrand = row.supplier_brand?.trim() || supplierLabel(row.supplier);
    const supplierModel = row.supplier_model?.trim() || row.supplier_product_name.trim() || row.supplier_product_id;
    const printifyBlueprintId =
        row.production_data.printify_blueprint_id ?? Number(row.supplier_product_id);
    const preferredProvider = providerOptions
        .filter((provider) => provider.minCostCents !== null)
        .sort((a, b) => (a.minCostCents ?? Number.MAX_SAFE_INTEGER) - (b.minCostCents ?? Number.MAX_SAFE_INTEGER))[0] ?? providerOptions[0];
    const allVariantIds = Array.from(new Set(providerOptions.flatMap((provider) => provider.variantIds)));
    const additionalPrintSideCents = row.pricing?.additional_print_side_cents ?? 0;
    const additionalPrintSideTaxCents =
        row.cost_tax_mode === "ex_gst"
            ? Math.round((additionalPrintSideCents * (row.cost_tax_rate_bps ?? 0)) / 10000)
            : 0;
    const retailCents = retailCentsForTaxSettings(row.default_price_cents, taxSettings);
    const configuredAdditionalSideRetail =
        row.pricing?.additional_print_side_retail_cents ?? additionalPrintSideCents + additionalPrintSideTaxCents;

    return {
        key: publicCatalogProductKey(row.supplier, row.supplier_product_id),
        name: row.merch_tent_name,
        brand: supplierBrand,
        model: supplierModel,
        category: row.category,
        garmentKind: row.garment_kind,
        defaultPrice: (retailCents / 100).toFixed(2),
        supplier: {
            key: row.supplier,
            name: supplierLabel(row.supplier),
            externalProductId: row.supplier_product_id,
            productUrl: row.supplier_product_url ?? "",
            automationMode: row.automation_mode,
            printify:
                row.supplier === "printify"
                    ? {
                        blueprintId: Number.isFinite(printifyBlueprintId) ? printifyBlueprintId : 0,
                        printProviderId: preferredProvider?.supplierProviderId
                            ? Number(preferredProvider.supplierProviderId)
                            : null,
                        variantIds: allVariantIds,
                    }
                    : undefined,
        },
        providerOptions,
        sizes: uniqueSorted([...row.sizes, ...providerOptions.flatMap((provider) => provider.sizes)]),
        colors: availableColors(row.colors, providerOptions.flatMap((provider) => provider.colors)),
        printAreas: designerPrintAreas(row),
        printAsset: {
            width: 2400,
            height: 3200,
            format: "image/png",
        },
        production: {
            method: row.production_data.method ?? "DTG",
            placements: row.production_data.placements ?? ["Front side", "Back side"],
            notes: row.production_data.notes ?? [],
            includedPrintSides: row.pricing?.included_print_sides ?? 1,
            additionalPrintSideCents,
            additionalPrintSideRetailCents:
                retailCentsForTaxSettings(configuredAdditionalSideRetail, taxSettings),
            artistProfitCents: row.pricing?.artist_profit_cents,
            platformProfitCents: row.pricing?.platform_profit_cents,
            customerInfo: parseCatalogProductInfo(row.production_data.customer_info),
            posterFormats: posterFormatsForRow(row),
        },
    };
}

export async function listDesignerCatalogProducts() {
    const supabase = getServerSupabase();
    const { data, error } = await supabase
        .from("supplier_catalog_products")
        .select("*, supplier_catalog_variants(supplier_variant_id, size_label, color_label, cost_cents, is_enabled)")
        .eq("status", "active")
        .order("created_at", { ascending: false });

    if (error) return [];

    const rows = (data ?? []) as SupplierCatalogProductRow[];
    const [priceMap, taxSettings] = await Promise.all([
        loadProductPriceMap(rows),
        loadTaxSettings(),
    ]);
    return groupCatalogRows(rows, priceMap, taxSettings);
}

export async function getDesignerCatalogProduct(key: string) {
    const supabase = getServerSupabase();
    if (/^mt-[a-f0-9]{16}$/.test(key)) {
        const products = await listDesignerCatalogProducts();
        return products.find((product) => product.key === key) ?? null;
    }

    const [supplier, ...productIdParts] = key.split("-");
    const supplierProductId = productIdParts.join("-");

    if (!supplier || !supplierProductId) return null;

    const { data, error } = await supabase
        .from("supplier_catalog_products")
        .select("*, supplier_catalog_variants(supplier_variant_id, size_label, color_label, cost_cents, is_enabled)")
        .eq("supplier", supplier)
        .eq("supplier_product_id", supplierProductId)
        .eq("status", "active")
        .order("created_at", { ascending: false });

    if (error || !data?.length) return null;

    const rows = data as SupplierCatalogProductRow[];
    const [priceMap, taxSettings] = await Promise.all([
        loadProductPriceMap(rows),
        loadTaxSettings(),
    ]);

    return groupCatalogRows(rows, priceMap, taxSettings)[0] ?? null;
}

async function loadTaxSettings(): Promise<PublicTaxSettings | null> {
    const supabase = getServerSupabase();
    const { data, error } = await supabase
        .from("tax_settings")
        .select("gst_registered, gst_effective_from, gst_rate_bps, pricing_mode")
        .eq("id", true)
        .maybeSingle();

    return error ? null : data as PublicTaxSettings | null;
}

async function loadProductPriceMap(rows: SupplierCatalogProductRow[]) {
    const supabase = getServerSupabase();
    const suppliers = Array.from(new Set(rows.map((row) => row.supplier)));
    const supplierProductIds = Array.from(new Set(rows.map((row) => row.supplier_product_id)));

    if (!suppliers.length || !supplierProductIds.length) {
        return new Map<string, SupplierCatalogProductPricingRow>();
    }

    const { data, error } = await supabase
        .from("supplier_catalog_product_pricing")
        .select("supplier, supplier_product_id, default_price_cents, artist_profit_cents, platform_profit_cents, included_print_sides, additional_print_side_cents, additional_print_side_retail_cents")
        .in("supplier", suppliers)
        .in("supplier_product_id", supplierProductIds);

    if (error) {
        return new Map<string, SupplierCatalogProductPricingRow>();
    }

    return new Map(
        ((data ?? []) as SupplierCatalogProductPricingRow[]).map((row) => [
            `${row.supplier}-${row.supplier_product_id}`,
            row,
        ])
    );
}

function groupCatalogRows(
    rows: SupplierCatalogProductRow[],
    priceMap = new Map<string, SupplierCatalogProductPricingRow>(),
    taxSettings: PublicTaxSettings | null = null
) {
    const groups = new Map<string, SupplierCatalogProductRow[]>();

    for (const row of rows) {
        const key = `${row.supplier}-${row.supplier_product_id}`;
        groups.set(key, [...(groups.get(key) ?? []), row]);
    }

    return Array.from(groups.values()).map((group) => {
        const seed = group[0];
        const providerOptions = group.map(catalogRowToProviderOption);
        const pricing = priceMap.get(`${seed.supplier}-${seed.supplier_product_id}`);
        return catalogRowToDesignerProduct(
            pricing === undefined
                ? seed
                : {
                    ...seed,
                    default_price_cents: pricing.default_price_cents,
                    pricing: {
                        artist_profit_cents: pricing.artist_profit_cents,
                        platform_profit_cents: pricing.platform_profit_cents,
                        included_print_sides: pricing.included_print_sides,
                        additional_print_side_cents: pricing.additional_print_side_cents,
                        additional_print_side_retail_cents: pricing.additional_print_side_retail_cents,
                    },
                },
            providerOptions,
            taxSettings
        );
    }).filter((product) => product.colors.length > 0);
}

function uniqueSorted(values: Array<string | null | undefined>) {
    return Array.from(new Set(values.filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b));
}

function availableColors(approvedColors: CatalogProductColor[], providerColorLabels: string[]) {
    const available = new Set(providerColorLabels.map((label) => label.toLowerCase()));
    return approvedColors
        .filter((color) => available.has((color.supplierColorName ?? color.label).toLowerCase()))
        .map((color) => ({
            ...color,
            value: resolvedCatalogColorHex(color.supplierColorName ?? color.label, color.value),
        }))
        .sort((a, b) => Number(!isBlackColor(a)) - Number(!isBlackColor(b)));
}

function isBlackColor(color: CatalogProductColor) {
    const name = (color.supplierColorName ?? color.label).trim().toLowerCase();
    return name === "black" || name === "black stone";
}

function supplierLabel(supplier: string) {
    if (supplier === "printify") return "Printify";
    if (supplier === "printful") return "Printful";
    return "Local supplier";
}
