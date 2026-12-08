interface WaitingRoom {
  id: string;
  joueur1: string;
  joueur2: string | null;
  player_ids: string[];
  max_players: number;
}

export function roomSeats(room: WaitingRoom): string[] {
  return room.player_ids.length ? room.player_ids : [room.joueur1, ...(room.joueur2 ? [room.joueur2] : [])];
}

export function prioritizeWaitingRooms<T extends WaitingRoom>(rooms: T[], userId: string): T[] {
  return rooms.filter((room) => roomSeats(room).length < room.max_players)
    .sort((a, b) => Number(roomSeats(b).includes(userId)) - Number(roomSeats(a).includes(userId))
      || roomSeats(b).length - roomSeats(a).length);
}

export function isRoomJoinConflict(message: string): boolean {
  return message === "Salon complet." || message === "Le salon a changé, réessayez." || message === "Salon introuvable.";
}