-- Offer the Prima poster in one vertical size: 20 x 24 inches.
-- Glossy and matte remain available as finishes for the same physical format.

update public.supplier_catalog_products
set
    sizes = jsonb_build_array('20" x 24" (Vertical)'),
    production_data = coalesce(production_data, '{}'::jsonb) || jsonb_build_object(
        'canonical_design_variant_id', 81400,
        'canonical_print_width', 6059,
        'canonical_print_height', 7259,
        'variant_print_areas', jsonb_build_object(
            '81400', jsonb_build_object(
                'width', 6059,
                'height', 7259,
                'orientation', 'vertical',
                'size', '20" x 24" (Vertical)'
            ),
            '81401', jsonb_build_object(
                'width', 6059,
                'height', 7259,
                'orientation', 'vertical',
                'size', '20" x 24" (Vertical)'
            )
        ),
        'notes', jsonb_build_array(
            'Single-sided, full-bleed vertical poster product.',
            'Available in one 20 x 24 inch vertical size.',
            'Glossy and matte finishes use the same exact output dimensions.'
        ),
        'orientation', 'vertical',
        'retail_size_map', jsonb_build_object(
            '20" x 24" (Vertical)', '20 x 24 in'
        ),
        'customer_info', jsonb_build_object(
            'about', 'Thick premium-paper posters bring artwork to life in a versatile 20 x 24 inch vertical format. Choose high-gloss 200 gsm paper for extra colour punch or smooth 300 gsm matte paper for a softer, low-reflection finish.',
            'features', jsonb_build_array(
                jsonb_build_object(
                    'title', 'Glossy or matte finish',
                    'description', 'Choose vivid high-gloss 200 gsm paper or smooth 300 gsm matte paper with restrained reflection.'
                ),
                jsonb_build_object(
                    'title', 'Vibrant colour reproduction',
                    'description', 'High-definition digital printing produces bright, crisp colour that matches detailed artwork.'
                ),
                jsonb_build_object(
                    'title', 'Premium paper stock',
                    'description', 'Substantial paper gives artwork a polished finish while remaining easy to frame or display.'
                ),
                jsonb_build_object(
                    'title', '20 x 24 inch vertical format',
                    'description', 'One versatile portrait size keeps designing, framing and fulfilment straightforward.'
                ),
                jsonb_build_object(
                    'title', 'Unframed',
                    'description', 'The poster arrives without a frame, ready for the customer to display their way.'
                )
            ),
            'care_instructions', jsonb_build_array(
                'Remove dust gently with a clean, soft, dry cloth',
                'Handle by the edges with clean, dry hands to reduce marks on the printed surface',
                'Keep away from moisture and do not apply cleaner directly to the paper',
                'If displayed behind acrylic or glass, apply cleaner to the cloth rather than toward the poster'
            ),
            'size_guide', jsonb_build_object(
                'unit', 'cm',
                'measurement_note', 'Measurements refer to the finished 20 x 24 inch vertical poster.',
                'length_label', 'Height',
                'measurements', jsonb_build_array(
                    jsonb_build_object(
                        'size', '20" x 24" (Vertical)',
                        'width', 50.8,
                        'length', 60.96
                    )
                )
            )
        )
    ),
    updated_at = now()
where supplier = 'printify'
  and supplier_product_id = '1079'
  and supplier_provider_name = 'Prima Printing';

update public.supplier_catalog_variants variant
set
    is_enabled = variant.supplier_variant_id in ('81400', '81401'),
    size_label = case
        when variant.supplier_variant_id in ('81400', '81401') then '20" x 24" (Vertical)'
        else variant.size_label
    end,
    updated_at = now()
from public.supplier_catalog_products product
where product.id = variant.catalog_product_id
  and product.supplier = 'printify'
  and product.supplier_product_id = '1079'
  and variant.supplier_variant_id between '81390' and '81401';
