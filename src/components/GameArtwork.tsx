import ludo from "@/assets/ludo.v2.svg.asset.json";
import chess from "@/assets/chess.v2.svg.asset.json";
import dune from "@/assets/dune.v2.svg.asset.json";
import maths from "@/assets/maths.v2.svg.asset.json";
import chou from "@/assets/chou.v2.svg.asset.json";
import ludoPiece from "@/assets/ludo_piece.v2.svg.asset.json";
import chessPiece from "@/assets/chess_piece.v2.svg.asset.json";
import dunePiece from "@/assets/dune_piece.v2.svg.asset.json";
import mathsPiece from "@/assets/maths_piece.v2.svg.asset.json";
import chouPiece from "@/assets/chou_piece.v2.svg.asset.json";

const art: Record<string, { board: string; piece: string }> = {
  ludo: { board: ludo.url, piece: ludoPiece.url },
  chess: { board: chess.url, piece: chessPiece.url },
  "dune-rush": { board: dune.url, piece: dunePiece.url },
  maths: { board: maths.url, piece: mathsPiece.url },
  "chou-reny": { board: chou.url, piece: chouPiece.url },
};
export function GameArtwork({ slug }: { slug: string }) {
  const item = art[slug];
  if (!item) return null;
  return <>
    <div className="liquid-game-board"><img src={item.board} alt="" aria-hidden="true" /><div className="liquid-game-frost" /></div>
    <img className="liquid-game-piece" src={item.piece} alt="" aria-hidden="true" />
  </>;
}