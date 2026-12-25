package api

import (
	"context"
	"database/sql"
)

// Signed-in reads by ID include link sharing. Guest and discovery rules differ.
// A nil board lets each route keep its own missing-resource response.
func (s *Server) readVisibleBoard(id, userID string) (*Board, bool, error) {
	board, err := s.readBoard(s.db, id)
	if err != nil {
		return nil, false, err
	}
	editor, err := isBoardEditor(s.db, id, userID)
	if err != nil {
		return nil, false, err
	}
	if board == nil || (board.OwnerID.String != userID && (board.Archived || (board.Visibility == "private" && !editor))) {
		return nil, false, nil
	}
	return board, editor, nil
}

// Check ownership inside the mutation transaction. The caller owns commit and
// rollback on success, including any operation-specific revision checks.
func (s *Server) beginOwnerEdit(ctx context.Context, id, userID string) (*sql.Tx, *Board, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	board, err := s.readBoard(tx, id)
	if err == nil && (board == nil || board.OwnerID.String != userID) {
		err = boardMissing()
	}
	if err != nil {
		tx.Rollback()
		return nil, nil, err
	}
	return tx, board, nil
}
