"""Seed the requested category and classification catalog."""

import uuid

from alembic import op
import sqlalchemy as sa

from app.category_defaults import ASSET_CATEGORY_DEFAULTS


revision = "0011_seed_asset_classifications"
down_revision = "0010_asset_category_groups"
branch_labels = None
depends_on = None


ALIASES = {
    "CNTT & thiết bị văn phòng": "Thiết bị CNTT, POS và văn phòng",
    "Nội thất": "Bàn ghế và nội thất",
    "Thiết bị bếp": "Thiết bị và dụng cụ bếp",
    "Nhà hàng & phục vụ": "Dụng cụ phục vụ, buffet và đồ bàn ăn",
    "Kỹ thuật & dụng cụ": "Dụng cụ và thiết bị kỹ thuật",
    "An ninh, an toàn & PCCC": "An ninh, an toàn và PCCC",
    "Hồ bơi & thể thao": "Thiết bị hồ bơi và tập luyện",
    "Tiếp đón khách": "Dụng cụ tiếp đón khách",
}


def _legacy_target(group: str, name: str) -> str:
    normalized = name.casefold()
    if group == "Buồng phòng & giặt là":
        cleaning_terms = ("máy chà", "hút bụi", "xe dọn", "xe vắt", "lau sàn", "vệ sinh kính", "xe đẩy")
        return "Thiết bị vệ sinh và xe đẩy" if any(term in normalized for term in cleaning_terms) else "Đồ vải và tiện nghi phòng khách"
    if group == "Đồ vải & đồng phục":
        uniform_terms = ("đồng phục", "tạp dề", "mũ", "giày", "áo")
        return "Đồng phục và bảo hộ lao động" if any(term in normalized for term in uniform_terms) else "Đồ vải và tiện nghi phòng khách"
    if group == "Vệ sinh & thu gom":
        waste_terms = ("thùng rác", "xẻng", "thu gom")
        return "Thùng rác và dụng cụ thu gom" if any(term in normalized for term in waste_terms) else "Thiết bị vệ sinh và xe đẩy"
    return ALIASES.get(group, group)


def upgrade() -> None:
    connection = op.get_bind()
    groups_table = sa.table(
        "asset_category_groups",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String(length=120)),
        schema="asset",
    )
    group_names = set(connection.execute(sa.text("SELECT name FROM asset.asset_category_groups")).scalars().all())
    for group in ASSET_CATEGORY_DEFAULTS:
        if group not in group_names:
            op.bulk_insert(groups_table, [{"id": uuid.uuid4(), "name": group}])
            group_names.add(group)

    legacy_rows = connection.execute(sa.text(
        "SELECT id, name, category_group FROM asset.asset_categories "
        "WHERE category_group IN ('Buồng phòng & giặt là', 'Đồ vải & đồng phục', 'Vệ sinh & thu gom')"
    )).all()
    for row in legacy_rows:
        target = _legacy_target(row.category_group, row.name)
        connection.execute(sa.text("UPDATE asset.asset_categories SET category_group = :target WHERE id = :id"), {"target": target, "id": row.id})
        connection.execute(sa.text(
            "UPDATE asset.assets SET source_data = jsonb_set(COALESCE(source_data, '{}'::jsonb), "
            "'{categoryGroup}', to_jsonb(CAST(:target AS text)), true) WHERE category_id = :id"
        ), {"target": target, "id": row.id})

    for old, target in ALIASES.items():
        connection.execute(sa.text("UPDATE asset.asset_categories SET category_group = :target WHERE category_group = :old"), {"target": target, "old": old})
        connection.execute(sa.text(
            "UPDATE asset.assets SET source_data = jsonb_set(COALESCE(source_data, '{}'::jsonb), "
            "'{categoryGroup}', to_jsonb(CAST(:target AS text)), true) "
            "WHERE source_data->>'categoryGroup' = :old"
        ), {"target": target, "old": old})
        old_id = connection.execute(sa.text("SELECT id FROM asset.asset_category_groups WHERE name = :name"), {"name": old}).scalar_one_or_none()
        target_id = connection.execute(sa.text("SELECT id FROM asset.asset_category_groups WHERE name = :name"), {"name": target}).scalar_one_or_none()
        if old_id and target_id:
            connection.execute(sa.text("DELETE FROM asset.asset_category_groups WHERE id = :id"), {"id": old_id})
        elif old_id:
            connection.execute(sa.text("UPDATE asset.asset_category_groups SET name = :target WHERE id = :id"), {"target": target, "id": old_id})

    for old in ("Buồng phòng & giặt là", "Đồ vải & đồng phục", "Vệ sinh & thu gom"):
        old_id = connection.execute(sa.text("SELECT id FROM asset.asset_category_groups WHERE name = :name"), {"name": old}).scalar_one_or_none()
        if old_id:
            connection.execute(sa.text("DELETE FROM asset.asset_category_groups WHERE id = :id"), {"id": old_id})

    for group, children in ASSET_CATEGORY_DEFAULTS.items():
        for name in children:
            category_id = connection.execute(sa.text("SELECT id FROM asset.asset_categories WHERE name = :name"), {"name": name}).scalar_one_or_none()
            if category_id:
                connection.execute(sa.text(
                    "UPDATE asset.asset_categories SET category_group = :group, is_active = true WHERE id = :id"
                ), {"group": group, "id": category_id})
            else:
                connection.execute(sa.text(
                    "INSERT INTO asset.asset_categories (id, name, category_group) VALUES (:id, :name, :group)"
                ), {"id": uuid.uuid4(), "name": name, "group": group})


def downgrade() -> None:
    # Keep the seeded lookup values on downgrade; assets may already reference them.
    pass
