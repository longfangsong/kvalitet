use crate::domain::order::{Order, OrderLine};

/// Somewhere orders can be read from.
pub trait OrderSource {
    fn load(&self, name: &str) -> std::io::Result<Order>;
}

/// Orders kept as text files, one `sku quantity` per line.
pub struct OrderFiles;

impl OrderSource for OrderFiles {
    fn load(&self, name: &str) -> std::io::Result<Order> {
        let text = std::fs::read_to_string(name)?;
        let lines = text
            .lines()
            .filter_map(|line| line.split_once(' '))
            .filter_map(|(sku, quantity)| {
                Some(OrderLine { sku: sku.to_owned(), quantity: quantity.parse().ok()? })
            })
            .collect();
        Ok(Order { lines })
    }
}
