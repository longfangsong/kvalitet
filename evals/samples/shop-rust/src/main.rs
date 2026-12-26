mod application;
mod domain;
mod infra;

fn main() {
    if let Err(error) = application::checkout::check_out("order.txt") {
        eprintln!("{error}");
    }
}
