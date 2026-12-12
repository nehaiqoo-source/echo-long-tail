use anchor_lang::prelude::*;
use anchor_lang::solana_program::{hash::hashv, pubkey};

declare_id!("J3m2HXSZyESmeSvDUkBLtEuxE6yG8ZBMZbqCRxkK9U8b");
pub const NETWORK: Pubkey = pubkey!("EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
pub const WINDOW: u64 = 3_600_000;
pub const MAX_SAFE: u64 = 9_007_199_254_740_991;
pub const SEALED: u8 = 0;
pub const OPEN: u8 = 1;
pub const CORRECT: u8 = 2;
pub const INCORRECT: u8 = 3;
pub const EXPIRED: u8 = 4;
pub const INSUFFICIENT: u8 = 5;

#[program]
pub mod echo_registry {
    use super::*;
    pub fn initialize(ctx: Context<Initialize>, resolver: Pubkey) -> Result<()> {
        require!(resolver != Pubkey::default(), EchoError::InvalidTerms);
        let c = &mut ctx.accounts.config;
        c.authority = ctx.accounts.authority.key();
        c.resolver = resolver;
        c.bump = ctx.bumps.config;
        Ok(())
    }
    pub fn create_public(ctx: Context<Create>, nonce: u64, terms: Terms) -> Result<()> {
        let now = now_ms()?;
        terms.validate()?;
        validate_window(terms.deadline_ms, terms.reveal_by_ms, now)?;
        let p = &mut ctx.accounts.prediction;
        p.owner = ctx.accounts.owner.key();
        p.nonce = nonce;
        p.resolver = ctx.accounts.config.resolver;
        p.created_ms = now;
        p.deadline_ms = terms.deadline_ms;
        p.reveal_by_ms = terms.reveal_by_ms;
        p.commitment = commitment(&p.owner, nonce, &terms, &[0; 32]);
        p.terms = terms;
        p.version = 2;
        p.state = OPEN;
        p.bump = ctx.bumps.prediction;
        Ok(())
    }
    pub fn create_sealed(ctx: Context<Create>, nonce: u64, digest: [u8; 32], deadline_ms: u64, reveal_by_ms: u64) -> Result<()> {
        let now = now_ms()?;
        validate_window(deadline_ms, reveal_by_ms, now)?;
        require!(digest != [0; 32], EchoError::InvalidTerms);
        let p = &mut ctx.accounts.prediction;
        p.owner = ctx.accounts.owner.key();
        p.nonce = nonce;
        p.resolver = ctx.accounts.config.resolver;
        p.created_ms = now;
        p.deadline_ms = deadline_ms;
        p.reveal_by_ms = reveal_by_ms;
        p.commitment = digest;
        p.version = 2;
        p.state = SEALED;
        p.bump = ctx.bumps.prediction;
        Ok(())
    }
    pub fn reveal(ctx: Context<Reveal>, terms: Terms, salt: [u8; 32]) -> Result<()> {
        let p = &mut ctx.accounts.prediction;
        require!(p.state == SEALED, EchoError::InvalidState);
        require!(now_ms()? <= p.reveal_by_ms, EchoError::RevealExpired);
        terms.validate()?;
        require!(terms.deadline_ms == p.deadline_ms && terms.reveal_by_ms == p.reveal_by_ms, EchoError::InvalidTerms);
        require!(commitment(&p.owner, p.nonce, &terms, &salt) == p.commitment, EchoError::CommitmentMismatch);
        p.terms = terms;
        p.state = OPEN;
        Ok(())
    }
    pub fn expire(ctx: Context<Expire>) -> Result<()> {
        let p = &mut ctx.accounts.prediction;
        require!(p.state == SEALED, EchoError::InvalidState);
        require!(now_ms()? > p.reveal_by_ms, EchoError::TooEarly);
        p.state = EXPIRED;
        Ok(())
    }
    // A trusted signer attests to source completeness. The chain checks the
    // committed window and recomputes the comparison; it cannot call CoinGecko.
    pub fn resolve(ctx: Context<Resolve>, evidence_hash: [u8; 32], observed_ms: u64, price_micros: u64, insufficient: bool) -> Result<()> {
        let p = &mut ctx.accounts.prediction;
        require!(p.state == OPEN, EchoError::InvalidState);
        require!(now_ms()? >= p.deadline_ms.checked_add(WINDOW).ok_or(EchoError::InvalidTerms)?, EchoError::TooEarly);
        require!(evidence_hash != [0; 32], EchoError::InvalidEvidence);
        if insufficient {
            require!(observed_ms == 0 && price_micros == 0, EchoError::InvalidEvidence);
            p.state = INSUFFICIENT;
        } else {
            require!(observed_ms >= p.deadline_ms && observed_ms <= p.deadline_ms + WINDOW, EchoError::InvalidEvidence);
            require!(price_micros > 0 && price_micros <= MAX_SAFE, EchoError::InvalidEvidence);
            let correct = if p.terms.operator == 0 { price_micros >= p.terms.target_micros } else { price_micros <= p.terms.target_micros };
            p.state = if correct { CORRECT } else { INCORRECT };
        }
        p.evidence_hash = evidence_hash;
        p.observed_ms = observed_ms;
        p.price_micros = price_micros;
        p.resolved_ms = now_ms()?;
        Ok(())
    }
}

fn now_ms() -> Result<u64> {
    let seconds = Clock::get()?.unix_timestamp;
    require!(seconds >= 0, EchoError::InvalidTerms);
    (seconds as u64).checked_mul(1000).ok_or_else(|| error!(EchoError::InvalidTerms))
}
fn validate_window(deadline: u64, reveal: u64, now: u64) -> Result<()> {
    require!(reveal > now && reveal <= deadline && deadline <= 8_640_000_000_000_000 - WINDOW, EchoError::InvalidTerms);
    Ok(())
}
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Default, InitSpace)]
pub struct Terms {
    #[max_len(100)]
    pub asset: String,
    pub operator: u8,
    pub target_micros: u64,
    pub deadline_ms: u64,
    pub reveal_by_ms: u64,
}
impl Terms {
    fn validate(&self) -> Result<()> {
        require!(!self.asset.is_empty() && self.asset.len() <= 100 && self.asset.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'), EchoError::InvalidTerms);
        require!(self.operator <= 1 && self.target_micros > 0 && self.target_micros <= MAX_SAFE && self.reveal_by_ms > 0 && self.reveal_by_ms <= self.deadline_ms && self.deadline_ms <= 8_640_000_000_000_000 - WINDOW, EchoError::InvalidTerms);
        Ok(())
    }
}
pub fn commitment(owner: &Pubkey, nonce: u64, terms: &Terms, salt: &[u8; 32]) -> [u8; 32] {
    hashv(&[b"echo-v2\0", crate::ID.as_ref(), NETWORK.as_ref(), owner.as_ref(), &nonce.to_le_bytes(), &terms.try_to_vec().expect("bounded terms serialization"), salt]).to_bytes()
}
#[account]
#[derive(InitSpace)]
pub struct Config { pub authority: Pubkey, pub resolver: Pubkey, pub bump: u8 }
#[account]
#[derive(InitSpace)]
pub struct Prediction {
    pub version: u8, pub owner: Pubkey, pub nonce: u64, pub resolver: Pubkey,
    pub commitment: [u8; 32], pub created_ms: u64, pub deadline_ms: u64, pub reveal_by_ms: u64,
    pub state: u8, pub terms: Terms, pub evidence_hash: [u8; 32],
    pub observed_ms: u64, pub price_micros: u64, pub resolved_ms: u64, pub bump: u8,
}
#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)] pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ EchoError::Unauthorized)]
    pub program: Program<'info, crate::program::EchoRegistry>,
    #[account(constraint = program_data.upgrade_authority_address == Some(authority.key()) @ EchoError::Unauthorized)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct Create<'info> {
    #[account(mut)] pub owner: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)] pub config: Account<'info, Config>,
    #[account(init, payer = owner, space = 8 + Prediction::INIT_SPACE, seeds = [b"prediction", owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub prediction: Account<'info, Prediction>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct Reveal<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner @ EchoError::Unauthorized, seeds = [b"prediction", prediction.owner.as_ref(), &prediction.nonce.to_le_bytes()], bump = prediction.bump)]
    pub prediction: Account<'info, Prediction>,
}
#[derive(Accounts)]
pub struct Expire<'info> {
    #[account(mut, seeds = [b"prediction", prediction.owner.as_ref(), &prediction.nonce.to_le_bytes()], bump = prediction.bump)]
    pub prediction: Account<'info, Prediction>,
}
#[derive(Accounts)]
pub struct Resolve<'info> {
    pub resolver: Signer<'info>,
    #[account(mut, has_one = resolver @ EchoError::Unauthorized, seeds = [b"prediction", prediction.owner.as_ref(), &prediction.nonce.to_le_bytes()], bump = prediction.bump)]
    pub prediction: Account<'info, Prediction>,
}
#[error_code]
pub enum EchoError {
    #[msg("Invalid prediction terms")] InvalidTerms,
    #[msg("Signer is not authorized")] Unauthorized,
    #[msg("Prediction cannot make this state transition")] InvalidState,
    #[msg("Reveal window has expired")] RevealExpired,
    #[msg("Commitment does not match the revealed terms")] CommitmentMismatch,
    #[msg("Observation window is still open")] TooEarly,
    #[msg("Invalid evidence attestation")] InvalidEvidence,
}
