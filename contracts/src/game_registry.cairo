//! StarkForge GameRegistry
//!
//! Fixed, non-upgradeable registry for the PoC:
//! - `publish_game`: records who published a game snapshot and its content hash.
//! - `submit_score`: records a player's score for a published game.
//!
//! It holds no funds, has no owner and no admin functions. Scores come from the
//! player's client and are NOT verified; never attach rewards to them as-is.
//!
//! `game_id` is the catalog UUID as a number: `0x` + the 32 hex digits without
//! dashes (fits in 128 bits). `content_hash` is the catalog's SHA-256
//! `contentHash` (64 hex digits) as a u256.

use starknet::ContractAddress;

/// Highest accepted score; matches the off-chain frame schema (9_999_999).
pub const MAX_SCORE: u64 = 9_999_999;

#[derive(Copy, Drop, Serde, PartialEq, Debug, starknet::Store)]
pub struct GameInfo {
    pub creator: ContractAddress,
    pub content_hash: u256,
    pub published_at: u64,
}

#[starknet::interface]
pub trait IGameRegistry<TContractState> {
    /// Publishes a game snapshot. The caller becomes its creator. A game id can
    /// be published only once.
    fn publish_game(ref self: TContractState, game_id: felt252, content_hash: u256);
    /// Submits the caller's score for a published game.
    fn submit_score(ref self: TContractState, game_id: felt252, score: u64);

    fn is_published(self: @TContractState, game_id: felt252) -> bool;
    /// Panics with `GAME_NOT_FOUND` if the game was never published.
    fn get_game(self: @TContractState, game_id: felt252) -> GameInfo;
    /// Best score of `player` in `game_id`, 0 if none.
    fn best_score(self: @TContractState, game_id: felt252, player: ContractAddress) -> u64;
    /// Number of scores ever submitted for `game_id`.
    fn score_count(self: @TContractState, game_id: felt252) -> u64;
    /// Number of games ever published.
    fn game_count(self: @TContractState) -> u64;
}

pub mod Errors {
    pub const GAME_ID_ZERO: felt252 = 'GAME_ID_ZERO';
    pub const CONTENT_HASH_ZERO: felt252 = 'CONTENT_HASH_ZERO';
    pub const ALREADY_PUBLISHED: felt252 = 'GAME_ALREADY_PUBLISHED';
    pub const GAME_NOT_FOUND: felt252 = 'GAME_NOT_FOUND';
    pub const SCORE_TOO_HIGH: felt252 = 'SCORE_TOO_HIGH';
}

#[starknet::contract]
pub mod GameRegistry {
    use core::num::traits::Zero;
    use starknet::storage::{
        Map, StorageMapReadAccess, StorageMapWriteAccess, StoragePointerReadAccess,
        StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address};
    use super::{Errors, GameInfo, IGameRegistry, MAX_SCORE};

    #[storage]
    struct Storage {
        games: Map<felt252, GameInfo>,
        best_scores: Map<(felt252, ContractAddress), u64>,
        score_counts: Map<felt252, u64>,
        total_games: u64,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        GamePublished: GamePublished,
        ScoreSubmitted: ScoreSubmitted,
    }

    #[derive(Drop, starknet::Event)]
    pub struct GamePublished {
        #[key]
        pub game_id: felt252,
        #[key]
        pub creator: ContractAddress,
        pub content_hash: u256,
    }

    #[derive(Drop, starknet::Event)]
    pub struct ScoreSubmitted {
        #[key]
        pub game_id: felt252,
        #[key]
        pub player: ContractAddress,
        pub score: u64,
        pub new_best: bool,
    }

    #[abi(embed_v0)]
    impl GameRegistryImpl of IGameRegistry<ContractState> {
        fn publish_game(ref self: ContractState, game_id: felt252, content_hash: u256) {
            assert(game_id != 0, Errors::GAME_ID_ZERO);
            assert(content_hash != 0, Errors::CONTENT_HASH_ZERO);
            assert(!self._is_published(game_id), Errors::ALREADY_PUBLISHED);

            let creator = get_caller_address();
            self
                .games
                .write(
                    game_id,
                    GameInfo { creator, content_hash, published_at: get_block_timestamp() },
                );
            self.total_games.write(self.total_games.read() + 1);
            self.emit(GamePublished { game_id, creator, content_hash });
        }

        fn submit_score(ref self: ContractState, game_id: felt252, score: u64) {
            assert(self._is_published(game_id), Errors::GAME_NOT_FOUND);
            assert(score <= MAX_SCORE, Errors::SCORE_TOO_HIGH);

            let player = get_caller_address();
            let key = (game_id, player);
            let new_best = score > self.best_scores.read(key);
            if new_best {
                self.best_scores.write(key, score);
            }
            self.score_counts.write(game_id, self.score_counts.read(game_id) + 1);
            self.emit(ScoreSubmitted { game_id, player, score, new_best });
        }

        fn is_published(self: @ContractState, game_id: felt252) -> bool {
            self._is_published(game_id)
        }

        fn get_game(self: @ContractState, game_id: felt252) -> GameInfo {
            let game = self.games.read(game_id);
            assert(game.creator.is_non_zero(), Errors::GAME_NOT_FOUND);
            game
        }

        fn best_score(self: @ContractState, game_id: felt252, player: ContractAddress) -> u64 {
            self.best_scores.read((game_id, player))
        }

        fn score_count(self: @ContractState, game_id: felt252) -> u64 {
            self.score_counts.read(game_id)
        }

        fn game_count(self: @ContractState) -> u64 {
            self.total_games.read()
        }
    }

    #[generate_trait]
    impl InternalImpl of InternalTrait {
        fn _is_published(self: @ContractState, game_id: felt252) -> bool {
            self.games.read(game_id).creator.is_non_zero()
        }
    }
}
