use crate::infra::order_file::{OrderFiles, OrderSource};

/// Reads an order and says what is in it; an empty one is refused.
pub fn check_out(name: &str) -> std::io::Result<()> {
    let source: Box<dyn OrderSource> = Box::new(OrderFiles);
    let order = source.load(name)?;
    if order.is_valid() || !order.has("gift-card") {
        return Err(std::io::Error::other("nothing to sell"));
    }
    println!("{} lines", order.lines.len());
    Ok(())
}
