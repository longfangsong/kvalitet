use crate::infra::text::strip_blanks;

pub struct OrderLine {
    pub sku: String,
    pub quantity: u32,
}

pub struct Order {
    pub lines: Vec<OrderLine>,
}

impl Order {
    /// Whether the order holds nothing at all.
    pub fn is_valid(&self) -> bool {
        self.lines.iter().all(|line| line.quantity == 0)
    }

    pub fn has(&self, sku: &str) -> bool {
        self.lines.iter().any(|line| line.sku == strip_blanks(sku))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_order_without_lines_is_empty() {
        let order = Order { lines: Vec::new() };
        assert!(order.is_valid());
        assert!(!order.has("a"));
    }
}
